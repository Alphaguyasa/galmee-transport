export const PARCEL_BUCKET = "tr-parcels";

export type PhotoRefusal = "closed" | "locked" | "other";

/** Why the server would not take a photo that waited on the phone. */
export function photoRefusal(message: string | undefined): PhotoRefusal {
  // A collected or cancelled parcel already stops the file itself; the storage service only says "row-level security".
  if (message?.includes("bad_status") || /row-level security/i.test(message ?? "")) return "closed";
  return message?.includes("not_allowed") ? "locked" : "other";
}

/** Anyone at the counter takes the first photo; once the parcel is on its way it is proof, and only the office replaces it. */
export function mayTakePhoto(parcel: { status: string; photoPath: string | null }, canManage: boolean): boolean {
  if (parcel.status === "collected" || parcel.status === "cancelled") return false;
  return parcel.photoPath === null || parcel.status === "received" || canManage;
}
