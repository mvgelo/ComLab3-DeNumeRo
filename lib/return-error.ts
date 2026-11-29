export function returnError(error: { code?: string; message: string }) {
  if (error.message.includes("Admin approval required")) return { error: "The approval QR or PIN is no longer valid. Ask an administrator to approve again.", status: 403 };
  if (error.message.includes("Device not found")) return { error: "That asset code is not registered. Check the device label.", status: 404 };
  if (error.message.includes("No single active loan")) return { error: "This device has no active borrowing record. It may already have been returned.", status: 409 };
  return { error: "Unable to save the return. Please try again or contact the administrator.", status: 503 };
}
