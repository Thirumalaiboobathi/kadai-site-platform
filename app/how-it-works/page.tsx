import type { Metadata } from "next";

export const metadata: Metadata = { title: "How Kadai Site works", description: "How a shop owner changes her website by chatting, and what keeps it safe." };

export default function HowItWorks() {
  return (
    <main className="doc">
      <a className="back" href="/login">&larr; Sign in <span lang="ta">· உள்நுழை</span></a>
      <h1>How Kadai Site works <span lang="ta">· இது எப்படி வேலை செய்கிறது</span></h1>
      <p>A small shop owner changes her website by chatting, in Tamil, Tanglish or English. An AI assistant prepares the change, she looks at a preview, and only her tap on <b>Approve</b> puts it live. One more tap on <b>Undo</b> takes it back.</p>
      <p className="ta" lang="ta">கடை உரிமையாளர் தமிழ், தங்கிலிஷ் அல்லது ஆங்கிலத்தில் பேசி இணையதளத்தை மாற்றலாம். AI உதவியாளர் மாற்றத்தை தயார் செய்வார், முன்னோட்டம் பார்த்து Approve அழுத்தினால் மட்டுமே வெளியாகும். Undo அழுத்தினால் பழையபடி திரும்பும்.</p>

      <h2>The flow <span lang="ta">· வழிமுறை</span></h2>
      <ol className="flow">
        <li><b>1. Ask.</b> The owner types, for example, "pongal offer banner podu, silk 20% off till 17th". <span className="ta" lang="ta">கேளுங்கள்.</span></li>
        <li><b>2. The assistant prepares it.</b> Amazon Nova Pro (on Amazon Bedrock) turns the sentence into a small structured request. A Strands agent then edits only the shop&apos;s <code>content/</code> and <code>theme/</code> files and opens a GitHub pull request. <span className="ta" lang="ta">உதவியாளர் தயார் செய்கிறார்.</span></li>
        <li><b>3. Preview.</b> Amplify builds the pull request on its own preview address. The owner sees a plain English + Tamil list of what will change, and the preview site. About 60 seconds. <span className="ta" lang="ta">முன்னோட்டம்.</span></li>
        <li><b>4. Approve.</b> Only the platform&apos;s Approve button merges the pull request. The shop goes live in about 25 seconds. <span className="ta" lang="ta">ஒப்புதல்.</span></li>
        <li><b>5. Undo.</b> Amplify&apos;s production alias moves back to the previous version (about 10 seconds), and a revert is committed so it stays undone. Every step is written to a plain-language history. <span className="ta" lang="ta">திரும்பப்பெறு.</span></li>
      </ol>

      <h2>Three safety layers, plus row level security <span lang="ta">· பாதுகாப்பு</span></h2>
      <ol>
        <li><b>Before anything is written: tool policy.</b> The assistant can only write <code>.json</code>, <code>.md</code>, <code>.css</code> and <code>.txt</code> files under <code>content/</code> and <code>theme/</code>. Code, config, secrets and path tricks are refused in code (54 unit tests). Requests for passwords or code changes are refused before any edit. The assistant has no merge tool, and it cannot open a second change while one is waiting.</li>
        <li><b>Before it goes live: preview and approval.</b> Every change is a pull request with its own preview. Only the owner&apos;s Approve merges it. A change nobody approves is cancelled after 15 minutes.</li>
        <li><b>After it went live: one-tap Undo.</b> An instant alias rollback plus a revert commit.</li>
        <li><b>Row level security on the data.</b> Each owner can read only her own shop&apos;s rows. Every write comes from a server route that checks who is signed in.</li>
      </ol>
      <p className="ta" lang="ta">1) எழுதுவதற்கு முன் விதிகள், 2) வெளியாவதற்கு முன் முன்னோட்டமும் ஒப்புதலும், 3) வெளியான பின் Undo. தரவில் ஒவ்வொரு உரிமையாளரும் தன் கடையை மட்டுமே பார்க்க முடியும்.</p>
      <p className="callout">The Tamil messages you see are built from fixed templates and the values you gave. The AI never writes free-form Tamil for you.</p>

      <h2>AWS services and why <span lang="ta">· AWS சேவைகள்</span></h2>
      <table>
        <tbody>
          <tr><th>Amplify Hosting (Gen 3)</th><td>Hosts the dashboard and the shop. Pull request previews, git deploys and instant rollback are the preview, approve, undo loop. Basic plan, $0.</td></tr>
          <tr><th>Amplify backend: Postgres + Better Auth</th><td>Sign-in and the data, with row level security.</td></tr>
          <tr><th>Amazon Bedrock: Nova Pro</th><td>The only model. Understands Tamil, Tanglish and English.</td></tr>
          <tr><th>AWS Lambda</th><td>Runs the Strands agent behind an IAM-protected URL. No server to run.</td></tr>
          <tr><th>AWS Secrets Manager</th><td>The agent&apos;s GitHub token, read at runtime and never stored in git.</td></tr>
          <tr><th>EventBridge Scheduler + Lambda</th><td>A ping every 3 days so the free-plan backend is never idle for 7 days.</td></tr>
          <tr><th>IAM, AWS Budgets</th><td>Narrow roles, everything tagged <code>project=kadai-site</code>, and a $10 a month budget alert.</td></tr>
        </tbody>
      </table>

      <h2>Cost per change <span lang="ta">· ஒரு மாற்றத்தின் செலவு</span></h2>
      <p className="callout">About <b>$0.011</b> (roughly &#8377;1) of Nova Pro tokens for one change. Amplify Hosting and backend run on the Basic plan: <b>$0</b>. Greetings and &quot;help&quot; never call the model, so they cost nothing.</p>

      <h2>Honest limits <span lang="ta">· வரம்புகள்</span></h2>
      <ul>
        <li>This is a demo of one shop. Sign-up and billing are not built; accounts are invited.</li>
        <li>The demo shop is shared. It goes back to its starting content when the first request arrives after a quiet spell of 2 hours or more.</li>
        <li>Each person can send up to 40 requests a day (the shared demo login: 20 a day, and 5 an hour from one network).</li>
      </ul>
      <p className="muted small">Source: github.com/Thirumalaiboobathi/kadai-site-platform and kadai-site-demo-shop.</p>
    </main>
  );
}
