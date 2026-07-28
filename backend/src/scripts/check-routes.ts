import { env } from "../config/env.js";

const baseUrl = process.env.API_BASE_URL ?? `http://localhost:${env.PORT}`;

async function request(path: string, options: RequestInit = {}, devEmail = "admin@iar.ac.in") {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      "x-dev-user": devEmail,
      "x-dev-email": devEmail,
      ...(options.headers ?? {})
    }
  });

  const body = await response.json();
  if (!response.ok) {
    throw new Error(`${options.method ?? "GET"} ${path} failed: ${response.status} ${JSON.stringify(body)}`);
  }

  console.log(`${options.method ?? "GET"} ${path}: ok`);
  return body.data;
}

async function expectFailure(path: string, options: RequestInit, devEmail: string) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      "x-dev-user": devEmail,
      "x-dev-email": devEmail,
      ...(options.headers ?? {})
    }
  });

  if (response.ok) {
    throw new Error(`${options.method ?? "GET"} ${path} unexpectedly succeeded.`);
  }

  console.log(`${options.method ?? "GET"} ${path}: expected failure ${response.status}`);
}

async function main() {
  await request("/health");
  const teams = await request("/admin/teams");
  if (teams.length !== 20) throw new Error(`Expected 20 teams, got ${teams.length}`);

  const pendingTeams = await request("/admin/teams?state=PENDING");
  const draftTeams = await request("/admin/teams?state=DRAFT");
  const individuals = await request("/admin/individuals");
  if (individuals.length !== 10) throw new Error(`Expected 10 individuals, got ${individuals.length}`);

  await request("/admin/announcements", {
    method: "POST",
    body: JSON.stringify({
      title: "Route check announcement",
      body: "This announcement was created by the Firestore route check script."
    })
  });
  await request("/announcements");

  if (pendingTeams.length > 0) {
    const approved = await request(`/admin/teams/${pendingTeams[0].id}/status`, {
      method: "PATCH",
      body: JSON.stringify({
        status: "APPROVED"
      })
    });

    if (approved.status !== "APPROVED" || approved.state !== "APPROVED") {
      throw new Error(`Admin approval did not persist. Got ${JSON.stringify({ status: approved.status, state: approved.state })}`);
    }

    const approvedTeams = await request("/admin/teams?state=APPROVED");
    const persisted = approvedTeams.some((team: { id: string; status: string; state: string }) => {
      return team.id === approved.id && team.status === "APPROVED" && team.state === "APPROVED";
    });

    if (!persisted) {
      throw new Error("Approved team was not returned by the persisted APPROVED state query.");
    }
  }

  await expectFailure(
    "/teams",
    {
      method: "POST",
      body: JSON.stringify({ name: "Second Team Attempt" })
    },
    "leader1@iar.ac.in"
  );

  if (draftTeams.length > 0) {
    await request(`/admin/teams/${draftTeams[0].id}`, {
      method: "DELETE"
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
