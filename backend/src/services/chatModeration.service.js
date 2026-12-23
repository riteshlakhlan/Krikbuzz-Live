
const blockedWords = [
  "kill yourself",
  "go die",
  "i will hurt you",
];

export async function moderateChatMessage(text) {
  const normalizedText = text.toLowerCase();

  const containsAbuse = blockedWords.some((word) =>
    normalizedText.includes(word)
  );

  if (containsAbuse) {
    return {
      allowed: false,
      reason: "Your message violates our community guidelines.",
    };
  }

  return {
    allowed: true,
    reason: null,
  };
}
