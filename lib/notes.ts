import { EXPIRED_NOTE } from "./expire";
// What the owner sees when the assistant did not make a change (agent blocked by policy, needs more detail, nothing to change).
export const NOTE: Record<string, string> = {
  blocked: "I can only change your offers, products, opening hours, contact details and colours. I can't do that one. Try asking for one of those. / என்னால் சலுகைகள், பொருட்கள், கடை நேரம், தொடர்பு விவரங்கள், நிறங்கள் மட்டுமே மாற்ற முடியும்.",
  rejected: "I can only change your offers, products, opening hours, contact details and colours. I can't do that one. Try asking for one of those. / என்னால் சலுகைகள், பொருட்கள், கடை நேரம், தொடர்பு விவரங்கள், நிறங்கள் மட்டுமே மாற்ற முடியும்.",
  clarify: "I need a little more detail to do this. Please write your request again with more detail. / இன்னும் சிறிது விவரம் தேவை. மீண்டும் எழுதுங்கள்.",
  no_change: "Your website already looks like that, so nothing was changed. / இது ஏற்கனவே அப்படியே உள்ளது.",
  busy: "Another change is already waiting for approval. Please approve or cancel it first, then ask again. / ஏற்கனவே ஒரு மாற்றம் ஒப்புதலுக்காக காத்திருக்கிறது. அதை ஏற்கவும் அல்லது ரத்து செய்யவும், பிறகு மீண்டும் கேளுங்கள்.",
  expired: EXPIRED_NOTE,
  demo_reset: "The demo shop was reset to its starting content, so this change is no longer on the website. / டெமோ கடை தொடக்க நிலைக்கு மாற்றப்பட்டது.",
};

