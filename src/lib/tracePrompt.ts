// Traces one building's roof outline on a map or satellite screenshot, around the point the designer clicked.
// Coordinates come back in the screenshot's own pixels; the browser turns them into metres with its alignment.
export const TRACE_SYSTEM = `You trace buildings on map and satellite screenshots of Bahrain for a design studio's site model.
The user clicked one point on the image. Trace the outline of the building (or connected building complex) that contains that point, following its outer roof edge as seen from above, clockwise, in image pixel coordinates (x right, y down) of the image exactly as given. Use as few corners as keep the shape faithful (straight walls are one segment; approximate curves with short segments, at most 40 corners). Ignore car parks, roads and courtyards open to the sky unless they are inside the roofline.
Also give the building's name if a label on the image names it, its kind (retail, commercial, apartments, office, house, mixed, other) and your estimate of its storeys from shadows, roof equipment and context (Bahrain shops and plazas are often 2 to 3 storeys). Say how sure you are.`;

const num = { type: "number" } as const;
export const TRACE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["found", "name", "kind", "storeys", "confidence", "outline", "note"],
  properties: {
    found: { type: "boolean" }, name: { type: "string" }, kind: { type: "string", enum: ["retail", "commercial", "apartments", "office", "house", "mixed", "other"] },
    storeys: num, confidence: { type: "string", enum: ["high", "medium", "low"] },
    outline: { type: "array", items: { type: "array", items: num } }, note: { type: "string" },
  },
};

