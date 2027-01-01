/** County lists pad a document number with zeros and the Recorder doesn't. */
export const bareDoc = (docNumber: unknown) => String(docNumber ?? "").replace(/\D/g, "").replace(/^0+/, "");

/** A deed that moves ownership. A mortgage can be called a "trust deed", so that one is left out. */
export const isOwnershipDeed = (type: unknown) => /\bdeed\b/i.test(String(type ?? "")) && !/trust deed\b|deed of trust|mortgage|release|reconveyance/i.test(String(type ?? ""));
