// Greetings, "help" and other messages that cannot be a website change get a clarifying reply WITHOUT calling the model.
// No imports on purpose: runs under `node --test` as well as in Next.

const WORDS = new Set(["hello", "hi", "hii", "hey", "helo", "hai", "hallo", "vanakkam", "vanakam", "வணக்கம்", "namaste", "help", "helpme", "உதவி", "test", "testing", "ok", "okay", "thanks", "thank", "you", "thankyou", "nandri", "நன்றி", "me", "pls", "please", "bye", "yes", "no", "sir", "madam", "anna", "akka", "good", "morning", "evening", "afternoon", "night", "how", "are", "what", "can", "do", "who", "is", "this", "to", "use", "it", "i", "ur", "your", "a", "the", "enna", "panna", "mudiyum", "seiya", "seiyalam", "epdi", "eppadi", "use", "pannuvadhu", "pannalam", "yaar", "neenga", "nee", "என்ன", "செய்ய", "முடியும்", "எப்படி", "நீங்கள்", "யார்"]);

/** True when the message has no digits and every word is a greeting / help word (or it is empty punctuation). */
export function isVague(text: string): boolean {
  const t = String(text ?? "").toLowerCase().normalize("NFC");
  const words = t.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  if (words.length === 0) return true;
  if (/\d/.test(t)) return false;
  if (words.length > 8) return false;
  return words.every((w) => WORDS.has(w));
}
