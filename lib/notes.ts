import { EXPIRED_NOTE } from "./expire";
// What the owner sees when the assistant did not make a change (agent blocked by policy, needs more detail, nothing to change).
export const NOTE: Record<string, string> = {
  blocked: "I can only change your offers, products, opening hours, contact details and colours. I can't do that one. Try asking for one of those. / என்னால் சலுகைகள், பொருட்கள், கடை நேரம், தொடர்பு விவரங்கள், நிறங்கள் மட்டுமே மாற்ற முடியும்.",
  rejected: "I can only change your offers, products, opening hours, contact details and colours. I can't do that one. Try asking for one of those. / என்னால் சலுகைகள், பொருட்கள், கடை நேரம், தொடர்பு விவரங்கள், நிறங்கள் மட்டுமே மாற்ற முடியும்.",
  clarify: "I can change your offers, products, shop timing and contact details. Tell me what to change, for example:\n\u2022 Add a Pongal offer, 15% off till 17th January\n\u2022 Kadai timing 9 to 9 maathu\n\u2022 Puthu saree add pannu, 2500 rs, green.\n\nநான் சலுகைகள், பொருட்கள், கடை நேரம், தொடர்பு விவரங்களை மாற்றுவேன். எதை மாற்ற வேண்டும் என்று சொல்லுங்கள். எடுத்துக்காட்டு:\n\u2022 பொங்கல் சலுகை சேர்க்கவும், 15% தள்ளுபடி, ஜனவரி 17 வரை\n\u2022 கடை நேரம் காலை 9 முதல் இரவு 9 வரை மாற்றவும்\n\u2022 புதிய புடவை சேர்க்கவும், ₹2500, பச்சை.",
  no_change: "Your website already looks like that, so nothing was changed. / இது ஏற்கனவே அப்படியே உள்ளது.",
  busy: "Another change is already waiting for approval. Please approve or cancel it first, then ask again. / ஏற்கனவே ஒரு மாற்றம் ஒப்புதலுக்காக காத்திருக்கிறது. அதை ஏற்கவும் அல்லது ரத்து செய்யவும், பிறகு மீண்டும் கேளுங்கள்.",
  expired: EXPIRED_NOTE,
  demo_reset: "The demo shop was reset to its starting content, so this change is no longer on the website. / டெமோ கடை தொடக்க நிலைக்கு மாற்றப்பட்டது.",
};

/** One line for the history list (the full text above is for the chat card). */
export const NOTE_SHORT: Record<string, string> = {
  clarify: "I need a little more detail to make a change. / மாற்றம் செய்ய இன்னும் சிறிது விவரம் தேவை.",
};
