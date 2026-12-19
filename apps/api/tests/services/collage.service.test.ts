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
    const { COLLAGE_TEMPLATE_SLOTS, COLLAGE_CAROUSEL_SLIDES } = await import("@/services/collage.service");
    const { collageTemplates } = await import("../../../web/src/lib/collage/templates");
    expect([...Object.keys(COLLAGE_TEMPLATE_SLOTS), ...Object.keys(COLLAGE_CAROUSEL_SLIDES)].sort()).toEqual(collageTemplates.map((template) => template.id).sort());
    for (const template of collageTemplates) {
      if (template.slides) {
        expect(COLLAGE_CAROUSEL_SLIDES[template.id]).toEqual({
          slides: template.slides.map((slide) => ({ slideId: slide.id, slots: slide.frames.map((frame) => frame.id) })),
          sharedSlots: template.sharedFrames?.map((frame) => frame.id) ?? [],
        });
      } else {
        expect(COLLAGE_TEMPLATE_SLOTS[template.id]).toEqual(template.frames.map((frame) => frame.id));
      }
    }
  });

  it("saves ordered carousel slides and rejects reordered or invalid slides", async () => {
    const { collageTemplates } = await import("../../../web/src/lib/collage/templates");
    const creator = await createTestUser();
    const { trip } = await createTrip(creator.id, "Carousel document trip");
    const template = collageTemplates.find((item) => item.id === "travel-story-v1")!;
    const document = { version: 2 as const, sharedSlots: template.sharedFrames!.map((frame) => ({
      slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0,
    })), slides: template.slides!.map((slide) => ({
      slideId: slide.id, caption: "", slots: slide.frames.map((frame) => ({
        slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0,
      })),
    })) };
    const project = await createCollageProject(trip.id, creator.id, { templateId: template.id, title: "Travel story", document });
    expect(project.document).toEqual(document);

    const reordered = { ...document, slides: [document.slides[1]!, document.slides[0]!, ...document.slides.slice(2)] };
    await expect(updateCollageProject(trip.id, project.id, creator.id, { templateId: template.id, title: "Travel story", document: reordered })).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
    const invalid = { ...document, slides: document.slides.map((slide, index) => index === 1 ? { ...slide, slots: [...slide.slots, slide.slots[0]!] } : slide) };
    await expect(updateCollageProject(trip.id, project.id, creator.id, { templateId: template.id, title: "Travel story", document: invalid })).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
    const duplicateShared = { ...document, sharedSlots: document.sharedSlots.map((slot, index) => index === 1 ? { ...slot, slotId: document.sharedSlots[0]!.slotId } : slot) };
    await expect(updateCollageProject(trip.id, project.id, creator.id, { templateId: template.id, title: "Travel story", document: duplicateShared })).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
    const { trip: anotherTrip } = await createTrip(creator.id, "Another carousel trip");
    const otherPhoto = await photo(anotherTrip.id, creator.id);
    const crossTrip = { ...document, slides: document.slides.map((slide, index) => index === document.slides.length - 1 ? {
      ...slide, slots: slide.slots.map((slot, slotIndex) => slotIndex === 0 ? { ...slot, mediaId: otherPhoto.id } : slot),
    } : slide) };
    await expect(updateCollageProject(trip.id, project.id, creator.id, { templateId: template.id, title: "Travel story", document: crossTrip })).rejects.toMatchObject({ code: "COLLAGE_MEDIA_UNAVAILABLE" });
    const unsupportedCutout = { ...document, slides: document.slides.map((slide, index) => index === 0 ? { ...slide, cutout: true } : slide) };
    await expect(updateCollageProject(trip.id, project.id, creator.id, { templateId: template.id, title: "Travel story", document: unsupportedCutout })).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
    await expect(updateCollageProject(trip.id, project.id, creator.id, input())).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
  });

  it("persists the scrapbook person-cutout choice on one of ten pages", async () => {
    const { collageTemplates } = await import("../../../web/src/lib/collage/templates");
    const creator = await createTestUser();
    const { trip } = await createTrip(creator.id, "Scrapbook document trip");
    const template = collageTemplates.find((item) => item.id === "scrapbook-journey-v1")!;
    const document = { version: 2 as const, sharedSlots: template.sharedFrames!.map((frame) => ({
      slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0,
    })), slides: template.slides!.map((slide, index) => ({
      slideId: slide.id, caption: "", ...(index === 0 ? { cutout: true, cutoutX: 0.35, cutoutY: 0.18, cutoutScale: 0.9 } : {}),
      slots: slide.frames.map((frame) => ({ slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 })),
    })) };
    const project = await createCollageProject(trip.id, creator.id, { templateId: template.id, title: "Scrapbook", document });
    expect(project.document).toEqual(document);
    const invalid = { ...document, slides: document.slides.map((slide, index) => index === 0 ? { ...slide, cutoutScale: 3 } : slide) };
    await expect(updateCollageProject(trip.id, project.id, creator.id, { templateId: template.id, title: "Scrapbook", document: invalid })).rejects.toMatchObject({ code: "COLLAGE_INVALID" });
  });

  it("saves each new scrapbook variation with its own slide and seam slots", async () => {
    const { scrapbookVariations } = await import("@tripsend/collage-templates");
    const creator = await createTestUser();
    const { trip } = await createTrip(creator.id, "Scrapbook variation trip");
    for (const template of scrapbookVariations) {
      const document = { version: 2 as const, slides: template.slides!.map((slide) => ({
        slideId: slide.id, caption: "", ...(slide.art?.cutoutDefault ? { cutout: true } : {}),
        slots: slide.frames.map((frame) => ({ slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 })),
      })), sharedSlots: template.sharedFrames!.map((frame) => ({ slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 })) };
      const project = await createCollageProject(trip.id, creator.id, { templateId: template.id, title: template.name, document });
      expect(project.document).toEqual(document);
    }
  });
});

describe("editorial collage projects", () => {
  it("creates all five new layouts using their exact photo slots", async () => {
    const { editorialTemplates } = await import("@tripsend/collage-templates");
    const slotsFor = (frames: readonly { id: string }[]) => frames.map((frame) => ({ slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 }));
    const creator = await createTestUser();
    const { trip } = await createTrip(creator.id, "Editorial collage trip");
    for (const template of editorialTemplates) {
      const document = template.slides ? { version: 2 as const,
        slides: template.slides.map((slide) => ({ slideId: slide.id, caption: "", slots: slotsFor(slide.frames) })),
        sharedSlots: slotsFor(template.sharedFrames ?? []),
      } : { version: 1 as const, caption: "", slots: slotsFor(template.frames) };
      const project = await createCollageProject(trip.id, creator.id, { templateId: template.id, title: template.name, document });
      expect(project.document).toEqual(document);
    }
  });
});

describe("reference-based story projects", () => {
  it("saves all five carousels and their continuous photo slots", async () => {
    const { storyTemplates } = await import("@tripsend/collage-templates");
    const creator = await createTestUser();
    const { trip } = await createTrip(creator.id, "Story template trip");
    const slotsFor = (frames: readonly { id: string }[]) => frames.map((frame) => ({ slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 }));
    for (const template of storyTemplates) {
      const document = { version: 2 as const,
        slides: template.slides!.map((slide) => ({ slideId: slide.id, caption: "", slots: slotsFor(slide.frames) })),
        sharedSlots: slotsFor(template.sharedFrames!),
      };
      const project = await createCollageProject(trip.id, creator.id, { templateId: template.id, title: template.name, document });
      expect(project.document).toEqual(document);
    }
  });
});
