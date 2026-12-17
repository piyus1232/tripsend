import { describe, expect, it } from "bun:test";
import { db } from "@/db/client";
import { tripMedia, tripMembers } from "@/models";
import {
  createCollageProject, deleteCollageProject, getCollageProject, listCollageProjects,
  updateCollageProject,
} from "@/services/collage.service";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

function input(mediaId: string | null = null) {
  return {
    templateId: "polaroid-pair-v1",
    title: "Our trip",
    document: {
      version: 1 as const,
      caption: "Remember this",
      slots: ["back", "front"].map((slotId) => ({
        slotId, mediaId, zoom: 1, offsetX: 0, offsetY: 0,
      })),
    },
  };
}

async function photo(tripId: string, userId: string, mimeType = "image/jpeg") {
  const [row] = await db.insert(tripMedia).values({
    tripId, uploaderUserId: userId, objectKey: `test/${crypto.randomUUID()}.jpg`,
    originalFilename: "test.jpg", mimeType, sizeBytes: 10, status: "uploaded",
  }).returning();
  if (!row) throw new Error("Media insert failed");
  return row;
}

describe("creator-owned collage projects", () => {
  it("creates, lists, updates and deletes only the creator's draft", async () => {
    const creator = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(creator.id, "Collage ownership trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const media = await photo(trip.id, creator.id);
    const project = await createCollageProject(trip.id, creator.id, input(media.id));

    expect((await listCollageProjects(trip.id, creator.id)).some((row) => row.id === project.id)).toBe(true);
    expect(await listCollageProjects(trip.id, member.id)).toEqual([]);
    await expect(getCollageProject(trip.id, project.id, member.id)).rejects.toMatchObject({ status: 404 });
    await expect(updateCollageProject(trip.id, project.id, member.id, input())).rejects.toMatchObject({ status: 404 });
    await expect(deleteCollageProject(trip.id, project.id, member.id)).rejects.toMatchObject({ status: 404 });

    const updated = await updateCollageProject(trip.id, project.id, creator.id, {
      ...input(media.id), title: "Edited trip",
    });
    expect(updated.title).toBe("Edited trip");
    await deleteCollageProject(trip.id, project.id, creator.id);
    await expect(getCollageProject(trip.id, project.id, creator.id)).rejects.toMatchObject({ status: 404 });
  });

  it("rejects non-members and photos from another trip or videos", async () => {
    const creator = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(creator.id, "Collage photo trip");
    const { trip: otherTrip } = await createTrip(creator.id, "Other collage trip");
    const otherPhoto = await photo(otherTrip.id, creator.id);
    const video = await photo(trip.id, creator.id, "video/mp4");

    await expect(createCollageProject(trip.id, outsider.id, input())).rejects.toMatchObject({ status: 403 });
    await expect(createCollageProject(trip.id, creator.id, input(otherPhoto.id))).rejects.toMatchObject({ code: "COLLAGE_MEDIA_UNAVAILABLE" });
    await expect(createCollageProject(trip.id, creator.id, input(video.id))).rejects.toMatchObject({ code: "COLLAGE_MEDIA_UNAVAILABLE" });
  });

  it("rejects duplicate or missing slots and out-of-range crop values", async () => {
    const creator = await createTestUser();
    const { trip } = await createTrip(creator.id, "Collage validation trip");
    const duplicate = input();
    duplicate.document.slots[1]!.slotId = "back";
    await expect(createCollageProject(trip.id, creator.id, duplicate)).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
    const crop = input();
    crop.document.slots[0]!.zoom = 9;
    await expect(createCollageProject(trip.id, creator.id, crop)).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
    const tooLong = input();
    tooLong.document.caption = "x".repeat(41);
    await expect(createCollageProject(trip.id, creator.id, tooLong)).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
  });
});

describe("collage template contract", () => {
  it("keeps API slot validation aligned with the frontend templates", async () => {
    const { COLLAGE_TEMPLATE_SLOTS } = await import("@/services/collage.service");
    const { collageTemplates } = await import("../../../web/src/lib/collage/templates");
    expect(Object.keys(COLLAGE_TEMPLATE_SLOTS).sort()).toEqual(collageTemplates.map((template) => template.id).sort());
    for (const template of collageTemplates) {
      expect(COLLAGE_TEMPLATE_SLOTS[template.id]).toEqual(template.frames.map((frame) => frame.id));
    }
  });
});
