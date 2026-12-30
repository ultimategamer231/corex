/** The longest side: a receipt stays readable, and the photo travels on a slow line. */
const LONGEST = 1800;

/** The same photo, small enough to send. A PDF, and what this browser cannot open, stays as it is. */
export async function smallPhoto(file: File, longest = LONGEST): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, longest / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const paper = canvas.getContext("2d");
    if (!paper) return file;
    paper.fillStyle = "white";
    paper.fillRect(0, 0, canvas.width, canvas.height);
    paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const blob = await new Promise<Blob | null>((done) => {
      canvas.toBlob(done, "image/jpeg", 0.8);
    });
    return blob && (blob.size < file.size || scale < 1)
      ? new File([blob], "receipt.jpg", { type: "image/jpeg" })
      : file;
  } catch {
    return file;
  }
}
