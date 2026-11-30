type DbError = { code?: string; message: string };

export function returnError(error: DbError) {
  if (error.message.includes("Admin approval required"))
    return { error: "The approval QR or PIN is no longer valid. Ask an administrator to approve again.", status: 403 };
  if (error.message.includes("Device not found"))
    return { error: "That asset code is not registered. Check the device label.", status: 404 };
  if (error.message.includes("No single active loan"))
    return { error: "This device has no active borrowing record. It may already have been returned.", status: 409 };
  return { error: "Unable to save the return. Please try again or contact the administrator.", status: 503 };
}

export function borrowError(error: DbError) {
  if (error.message.includes("Device unavailable") || error.code === "23505")
    return { error: "That device is not available right now. Choose another device.", status: 409 };
  if (error.message.includes("Invalid return date"))
    return { error: "Choose a return date from today up to 30 days ahead.", status: 400 };
  if (error.message.includes("Administrator approval"))
    return { error: "That administrator approval is not valid.", status: 403 };
  if (error.message.includes("Student required"))
    return { error: "Only registered students can borrow with a student account.", status: 403 };
  return { error: "Unable to record this loan. Please try again or ask an administrator.", status: 503 };
}
