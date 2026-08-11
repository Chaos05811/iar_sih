import fs from "fs";
import {
  CloudWatchClient,
  GetMetricStatisticsCommand
} from "@aws-sdk/client-cloudwatch";
import { env } from "../config/env.js";

const AMPLIFY_CACHE_MS = 60_000;
const AMPLIFY_WINDOW_MINUTES = 60;

type NicCounters = { rxBytes: number; txBytes: number; iface: string };

type Ec2Sample = {
  at: number;
  rxBytes: number;
  txBytes: number;
  iface: string;
};

let lastEc2Sample: Ec2Sample | null = null;

type AmplifyCache = {
  at: number;
  payload: AmplifyNetworkSnapshot;
};

let amplifyCache: AmplifyCache | null = null;
let cloudWatchClient: CloudWatchClient | null = null;

export type Ec2NetworkSnapshot = {
  source: "proc" | "unavailable";
  iface: string | null;
  /** Host cumulative since boot (from NIC counters). */
  inboundBytesTotal: number | null;
  outboundBytesTotal: number | null;
  /** Instantaneous rate between samples (bytes/sec). */
  inboundBps: number | null;
  outboundBps: number | null;
  inboundMbps: number | null;
  outboundMbps: number | null;
  sampleIntervalSec: number | null;
  note?: string;
};

export type AmplifyNetworkSnapshot = {
  source: "cloudwatch" | "unconfigured" | "error";
  windowMinutes: number;
  /** CloudFront/Amplify → clients (egress). */
  outboundBytes: number | null;
  /** Clients → CloudFront/Amplify (ingress). */
  inboundBytes: number | null;
  outboundMbpsAvg: number | null;
  inboundMbpsAvg: number | null;
  distributionId: string | null;
  amplifyAppId: string | null;
  fetchedAt: string | null;
  note?: string;
  error?: string;
};

export type NetworkSnapshot = {
  ec2: Ec2NetworkSnapshot;
  amplify: AmplifyNetworkSnapshot;
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function bpsToMbps(bps: number): number {
  return round1((bps * 8) / 1_000_000);
}

function avgMbps(bytes: number, windowMinutes: number): number {
  const seconds = Math.max(1, windowMinutes * 60);
  return bpsToMbps(bytes / seconds);
}

/** Sum RX/TX across non-loopback interfaces from /proc/net/dev (Linux EC2). */
function readProcNetDev(): NicCounters | null {
  try {
    const text = fs.readFileSync("/proc/net/dev", "utf8");
    const lines = text.split("\n").slice(2);
    let rxBytes = 0;
    let txBytes = 0;
    const ifaces: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const colon = trimmed.indexOf(":");
      if (colon < 0) continue;
      const iface = trimmed.slice(0, colon).trim();
      if (!iface || iface === "lo") continue;
      const parts = trimmed.slice(colon + 1).trim().split(/\s+/);
      const rx = Number(parts[0]);
      const tx = Number(parts[8]);
      if (!Number.isFinite(rx) || !Number.isFinite(tx)) continue;
      rxBytes += rx;
      txBytes += tx;
      ifaces.push(iface);
    }

    if (!ifaces.length) return null;
    return { rxBytes, txBytes, iface: ifaces.join("+") };
  } catch {
    return null;
  }
}

function sampleEc2Network(): Ec2NetworkSnapshot {
  const counters = readProcNetDev();
  if (!counters) {
    return {
      source: "unavailable",
      iface: null,
      inboundBytesTotal: null,
      outboundBytesTotal: null,
      inboundBps: null,
      outboundBps: null,
      inboundMbps: null,
      outboundMbps: null,
      sampleIntervalSec: null,
      note: "Host NIC counters need Linux /proc/net/dev (EC2). Unavailable on this host."
    };
  }

  const now = Date.now();
  let inboundBps: number | null = null;
  let outboundBps: number | null = null;
  let sampleIntervalSec: number | null = null;

  if (lastEc2Sample) {
    const elapsedSec = Math.max(0.001, (now - lastEc2Sample.at) / 1000);
    sampleIntervalSec = round1(elapsedSec);
    const dRx = Math.max(0, counters.rxBytes - lastEc2Sample.rxBytes);
    const dTx = Math.max(0, counters.txBytes - lastEc2Sample.txBytes);
    inboundBps = Math.round(dRx / elapsedSec);
    outboundBps = Math.round(dTx / elapsedSec);
  }

  lastEc2Sample = {
    at: now,
    rxBytes: counters.rxBytes,
    txBytes: counters.txBytes,
    iface: counters.iface
  };

  return {
    source: "proc",
    iface: counters.iface,
    inboundBytesTotal: counters.rxBytes,
    outboundBytesTotal: counters.txBytes,
    inboundBps,
    outboundBps,
    inboundMbps: inboundBps == null ? null : bpsToMbps(inboundBps),
    outboundMbps: outboundBps == null ? null : bpsToMbps(outboundBps),
    sampleIntervalSec,
    note:
      inboundBps == null
        ? "Rate available after the next sample (~5s)."
        : "Live host NIC rates (all non-loopback interfaces)."
  };
}

function getCloudWatch(): CloudWatchClient {
  if (!cloudWatchClient) {
    // CloudFront standard metrics are published to us-east-1.
    cloudWatchClient = new CloudWatchClient({
      region: env.AWS_CLOUDFRONT_METRICS_REGION
    });
  }
  return cloudWatchClient;
}

async function sumMetric(input: {
  namespace: string;
  metricName: string;
  dimensions: { Name: string; Value: string }[];
  start: Date;
  end: Date;
}): Promise<number> {
  const res = await getCloudWatch().send(
    new GetMetricStatisticsCommand({
      Namespace: input.namespace,
      MetricName: input.metricName,
      Dimensions: input.dimensions,
      StartTime: input.start,
      EndTime: input.end,
      Period: 300,
      Statistics: ["Sum"]
    })
  );
  return (res.Datapoints || []).reduce((acc, dp) => acc + (Number(dp.Sum) || 0), 0);
}

async function fetchAmplifyNetwork(): Promise<AmplifyNetworkSnapshot> {
  const distributionId = env.AWS_CLOUDFRONT_DISTRIBUTION_ID?.trim() || null;
  const amplifyAppId = env.AWS_AMPLIFY_APP_ID?.trim() || null;
  const windowMinutes = AMPLIFY_WINDOW_MINUTES;

  if (!distributionId && !amplifyAppId) {
    return {
      source: "unconfigured",
      windowMinutes,
      outboundBytes: null,
      inboundBytes: null,
      outboundMbpsAvg: null,
      inboundMbpsAvg: null,
      distributionId: null,
      amplifyAppId: null,
      fetchedAt: null,
      note:
        "Set AWS_CLOUDFRONT_DISTRIBUTION_ID (preferred) or AWS_AMPLIFY_APP_ID on the API host to load Amplify traffic from CloudWatch."
    };
  }

  if (amplifyCache && Date.now() - amplifyCache.at < AMPLIFY_CACHE_MS) {
    return amplifyCache.payload;
  }

  const end = new Date();
  const start = new Date(end.getTime() - windowMinutes * 60_000);

  try {
    let outboundBytes = 0;
    let inboundBytes = 0;

    if (distributionId) {
      const dims = [
        { Name: "DistributionId", Value: distributionId },
        { Name: "Region", Value: "Global" }
      ];
      outboundBytes = await sumMetric({
        namespace: "AWS/CloudFront",
        metricName: "BytesDownloaded",
        dimensions: dims,
        start,
        end
      });
      inboundBytes = await sumMetric({
        namespace: "AWS/CloudFront",
        metricName: "BytesUploaded",
        dimensions: dims,
        start,
        end
      });
    } else if (amplifyAppId) {
      const dims = [{ Name: "App", Value: amplifyAppId }];
      outboundBytes = await sumMetric({
        namespace: "AWS/AmplifyHosting",
        metricName: "BytesDownloaded",
        dimensions: dims,
        start,
        end
      });
      // AmplifyHosting typically exposes download (egress); upload may be absent.
      try {
        inboundBytes = await sumMetric({
          namespace: "AWS/AmplifyHosting",
          metricName: "BytesUploaded",
          dimensions: dims,
          start,
          end
        });
      } catch {
        inboundBytes = 0;
      }
    }

    const payload: AmplifyNetworkSnapshot = {
      source: "cloudwatch",
      windowMinutes,
      outboundBytes: Math.round(outboundBytes),
      inboundBytes: Math.round(inboundBytes),
      outboundMbpsAvg: avgMbps(outboundBytes, windowMinutes),
      inboundMbpsAvg: avgMbps(inboundBytes, windowMinutes),
      distributionId,
      amplifyAppId,
      fetchedAt: new Date().toISOString(),
      note: distributionId
        ? `CloudFront last ${windowMinutes}m (BytesDownloaded / BytesUploaded). Cached ~60s.`
        : `AmplifyHosting last ${windowMinutes}m. Cached ~60s.`
    };
    amplifyCache = { at: Date.now(), payload };
    return payload;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const payload: AmplifyNetworkSnapshot = {
      source: "error",
      windowMinutes,
      outboundBytes: null,
      inboundBytes: null,
      outboundMbpsAvg: null,
      inboundMbpsAvg: null,
      distributionId,
      amplifyAppId,
      fetchedAt: new Date().toISOString(),
      error: message,
      note: "CloudWatch fetch failed — check IAM cloudwatch:GetMetricStatistics and IDs."
    };
    // Short cache on error to avoid hammering.
    amplifyCache = { at: Date.now(), payload };
    return payload;
  }
}

export async function getNetworkSnapshot(): Promise<NetworkSnapshot> {
  const [ec2, amplify] = await Promise.all([
    Promise.resolve(sampleEc2Network()),
    fetchAmplifyNetwork()
  ]);
  return { ec2, amplify };
}
