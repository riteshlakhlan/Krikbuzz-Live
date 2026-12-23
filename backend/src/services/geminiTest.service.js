
import { gemini, GEMINI_MODEL } from "../config/gemini.js";

export async function testGemini() {
  const response = await gemini.interactions.create({
    model: GEMINI_MODEL,
    input: "Reply with exactly: Krikbuzz Live AI connected successfully!",
  });

  return response.output_text;
}
