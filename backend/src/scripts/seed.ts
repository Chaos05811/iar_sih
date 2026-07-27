import { Timestamp, WriteBatch } from "firebase-admin/firestore";
import { TEAM_MAX_SIZE, type TeamStatus } from "../config/constants.js";
import { env } from "../config/env.js";
import { firestore } from "../config/firestore.js";
import {
  announcementsCollection,
  notificationsCollection,
  programSettingsCollection,
  teamCodesCollection,
  teamRequestsCollection,
  teamsCollection,
  usersCollection
} from "../utils/firestoreRefs.js";

const departments = [
  "Computer Engineering",
  "Information Technology",
  "Electronics",
  "Mechanical Engineering",
  "Civil Engineering"
];

const leaderNames = [
  "Aarav Shah",
  "Diya Patel",
  "Vivaan Mehta",
  "Anaya Desai",
  "Ishaan Rao",
  "Kiara Nair",
  "Reyansh Iyer",
  "Myra Joshi",
  "Advik Kumar",
  "Sara Sheikh",
  "Kabir Trivedi",
  "Nisha Menon",
  "Arjun Soni",
  "Tara Bhat",
  "Rohan Pillai",
  "Meera Vyas",
  "Dev Malhotra",
  "Aisha Khan",
  "Yash Agarwal",
  "Prisha Jain"
];

const teamNames = [
  "Quantum Coders",
  "Byte Brigade",
  "Neural Ninjas",
  "Syntax Squad",
  "Data Drifters",
  "Cloud Catalysts",
  "Pixel Pioneers",
  "Logic League",
  "Circuit Breakers",
  "Stack Storm",
  "Algo Atlas",
  "Runtime Rebels",
  "Deploy Dynasty",
  "Vision Vault",
  "Sprint Sparks",
  "API Avengers",
  "Kernel Crew",
  "Signal Syndicate",
  "Cache Command",
  "Nova Nodes"
];

const individualNames = [
  "Nisha Solo",
  "Kabir Solo",
  "Meera Solo",
  "Ritika Sen",
  "Harsh Vora",
  "Pooja Nambiar",
  "Neil Contractor",
  "Sanya Kapoor",
  "Manan Bhatt",
  "Avni Raval"
];

function deptFor(index: number) {
  return departments[index % departments.length];
}

function semFor(index: number) {
  return 3 + (index % 6);
}

function genderFor(index: number) {
  return index % 3 === 0 ? "Female" : index % 3 === 1 ? "Male" : "Other";
}

function statusFor(index: number): TeamStatus | null {
  if (index < 7) return null;
  if (index < 12) return "APPROVED";
  if (index < 15) return "REJECTED";
  return null;
}

function submittedAtFor(index: number) {
  if (index >= 15) return null;
  return Timestamp.fromDate(new Date(Date.now() - (20 - index) * 60 * 60 * 1000));
}

async function deleteCollection(collection: FirebaseFirestore.CollectionReference) {
  const snapshot = await collection.get();
  let batch: WriteBatch = firestore.batch();
  let count = 0;

  for (const doc of snapshot.docs) {
    batch.delete(doc.ref);
    count += 1;
    if (count % 450 === 0) {
      await batch.commit();
      batch = firestore.batch();
    }
  }

  if (count % 450 !== 0) {
    await batch.commit();
  }
}

async function main() {
  const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  if (!usingEmulator && !env.CONFIRM_FIRESTORE_RESET) {
    throw new Error(
      "Refusing to reset real Firestore without CONFIRM_FIRESTORE_RESET=true. This seed deletes and recreates app collections."
    );
  }

  await Promise.all([
    deleteCollection(notificationsCollection),
    deleteCollection(teamRequestsCollection),
    deleteCollection(announcementsCollection),
    deleteCollection(teamCodesCollection),
    deleteCollection(teamsCollection),
    deleteCollection(usersCollection),
    deleteCollection(programSettingsCollection)
  ]);

  const now = Timestamp.now();
  const adminEmail = "admin@iar.ac.in";
  await usersCollection.doc(adminEmail).set({
    id: adminEmail,
    firebaseUid: "dev-admin",
    email: adminEmail,
    name: "Admin User",
    sem: 8,
    dept: "Computer Engineering",
    gender: "Other",
    role: "ADMIN",
    teamId: null,
    createdAt: now,
    updatedAt: now
  });

  const teams = [];

  for (let teamIndex = 0; teamIndex < 20; teamIndex += 1) {
    const teamId = teamsCollection.doc().id;
    const status = statusFor(teamIndex);
    const memberTarget = teamIndex >= 15 ? (teamIndex % 2 === 0 ? 3 : 4) : TEAM_MAX_SIZE;
    const teamCode = `TEAM${String(teamIndex + 1).padStart(2, "0")}`;
    const leaderEmail = `leader${teamIndex + 1}@iar.ac.in`;
    const memberEmails = [leaderEmail];

    await usersCollection.doc(leaderEmail).set({
      id: leaderEmail,
      firebaseUid: `dev-leader-${teamIndex + 1}`,
      email: leaderEmail,
      name: leaderNames[teamIndex],
      sem: semFor(teamIndex),
      dept: deptFor(teamIndex),
      gender: genderFor(teamIndex),
      role: "LEADER",
      teamId,
      createdAt: now,
      updatedAt: now
    });

    for (let memberIndex = 1; memberIndex < memberTarget; memberIndex += 1) {
      const email = `team${teamIndex + 1}.member${memberIndex}@iar.ac.in`;
      memberEmails.push(email);
      await usersCollection.doc(email).set({
        id: email,
        firebaseUid: `dev-team-${teamIndex + 1}-member-${memberIndex}`,
        email,
        name: `${teamNames[teamIndex]} Member ${memberIndex}`,
        sem: semFor(teamIndex + memberIndex),
        dept: deptFor(teamIndex + memberIndex),
        gender: genderFor(teamIndex + memberIndex),
        role: "MEMBER",
        teamId,
        createdAt: now,
        updatedAt: now
      });
    }

    const submittedAt = submittedAtFor(teamIndex);
    const reviewedAt =
      status === "APPROVED" || status === "REJECTED"
        ? Timestamp.fromDate(new Date(Date.now() - (10 - (teamIndex % 5)) * 60 * 60 * 1000))
        : null;

    const team = {
      id: teamId,
      teamCode,
      name: teamNames[teamIndex],
      maxSize: TEAM_MAX_SIZE,
      status,
      feedback: status === "REJECTED" ? "Please confirm all member details and resubmit after corrections." : null,
      submittedAt,
      reviewedAt,
      leaderEmail,
      memberEmails,
      createdAt: now,
      updatedAt: now
    };

    await teamsCollection.doc(teamId).set(team);
    await teamCodesCollection.doc(teamCode).set({ teamId, createdAt: now });
    teams.push(team);
  }

  await Promise.all(
    individualNames.map((name, index) => {
      const email = `individual${index + 1}@iar.ac.in`;
      return usersCollection.doc(email).set({
        id: email,
        firebaseUid: `dev-individual-${index + 1}`,
        email,
        name,
        sem: semFor(index),
        dept: deptFor(index + 2),
        gender: genderFor(index),
        role: "INDIVIDUAL",
        teamId: null,
        createdAt: now,
        updatedAt: now
      });
    })
  );

  await Promise.all(
    [
      {
        title: "Registration review started",
        body: "Admins are now reviewing full team submissions."
      },
      {
        title: "Incomplete teams can still add members",
        body: "Teams with open slots should complete all 6 members before submitting for approval."
      },
      {
        title: "Keep profiles updated",
        body: "Make sure your semester and department details are accurate before final review."
      }
    ].map((announcement) => {
      const ref = announcementsCollection.doc();
      return ref.set({
        id: ref.id,
        ...announcement,
        postedByEmail: adminEmail,
        createdAt: now
      });
    })
  );

  await programSettingsCollection.doc("main").set({
    id: "main",
    resultsPublished: false,
    publishedAt: null
  });

  console.log({
    admin: adminEmail,
    teams: teams.length,
    incompleteTeams: teams.filter((team) => team.memberEmails.length < TEAM_MAX_SIZE).length,
    individuals: individualNames.length,
    states: {
      PENDING: teams.filter((team) => team.submittedAt && !team.status).length,
      APPROVED: teams.filter((team) => team.status === "APPROVED").length,
      REJECTED: teams.filter((team) => team.status === "REJECTED").length,
      DRAFT: teams.filter((team) => !team.submittedAt && !team.status).length
    }
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
