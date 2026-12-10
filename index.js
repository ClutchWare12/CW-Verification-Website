
require("dotenv").config();

const express = require("express");
const crypto = require("crypto");

const app = express();

app.set("trust proxy", 1);

const PORT = process.env.PORT || 3000;

const {
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  BOT_TOKEN,
  GUILD_ID,
  VERIFIED_ROLE_ID,
  BASE_URL,
  SESSION_SECRET
} = process.env;

const required = [
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  BOT_TOKEN,
  GUILD_ID,
  VERIFIED_ROLE_ID,
  BASE_URL,
  SESSION_SECRET
];

if (required.some(value => !value)) {
  console.error("Missing required Railway environment variables.");
  process.exit(1);
}

const baseUrl = BASE_URL.replace(/\/$/, "");
const redirectUri = `${baseUrl}/callback`;

const pendingStates = new Map();

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function page(title, content) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | CLUTCHWARE</title>
<style>
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: #08080d;
  color: white;
  font-family: Arial, sans-serif;
}
.card {
  width: 100%;
  max-width: 460px;
  padding: 42px 30px;
  text-align: center;
  background: #11111b;
  border: 1px solid #34204f;
  border-radius: 18px;
  box-shadow: 0 0 45px #8b5cf622;
}
.logo {
  color: #a78bfa;
  font-size: 34px;
  font-weight: 900;
  letter-spacing: 3px;
}
h1 { font-size: 26px; margin: 24px 0 12px; }
p { color: #aaa7b8; line-height: 1.6; }
.button {
  display: block;
  margin-top: 28px;
  padding: 16px;
  border-radius: 9px;
  background: #8b5cf6;
  color: white;
  text-decoration: none;
  font-weight: bold;
  transition: .2s;
}
.button:hover { background: #7543df; }
.footer {
  margin-top: 30px;
  color: #716b80;
  font-size: 12px;
  letter-spacing: 2px;
}
.status { font-size: 48px; }
</style>
</head>
<body>
<div class="card">
  <div class="logo">CW</div>
  ${content}
  <div class="footer">CLUTCHWARE • OFFICIAL VERIFICATION</div>
</div>
</body>
</html>`;
}

function homePage() {
  return page("Verify", `
    <h1>Discord Verification</h1>
    <p>Welcome to ClutchWare. Connect your Discord account below to verify your membership and receive your CW-verified role.</p>
    <a class="button" href="/auth/discord">VERIFY WITH DISCORD</a>
  `);
}

app.get("/", (req, res) => {
  res.send(homePage());
});

app.get("/auth/discord", (req, res) => {
  const state = crypto.randomBytes(32).toString("hex");

  pendingStates.set(state, Date.now());

  const cleanup = setTimeout(() => {
    pendingStates.delete(state);
  }, 10 * 60 * 1000);

  if (cleanup.unref) cleanup.unref();

  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify",
    state
  });

  res.redirect(
    `https://discord.com/oauth2/authorize?${params.toString()}`
  );
});

app.get("/callback", async (req, res) => {
  const { code, state } = req.query;

  if (!code || !state || typeof state !== "string") {
    return res.status(400).send(
      page("Error", "<h1>Verification failed</h1><p>Invalid verification request. Please try again.</p>")
    );
  }

  const created = pendingStates.get(state);

  if (!created || Date.now() - created > 10 * 60 * 1000) {
    return res.status(400).send(
      page("Expired", "<h1>Link expired</h1><p>Please return to the verification page and try again.</p>")
    );
  }

  pendingStates.delete(state);

  try {
    const tokenResponse = await fetch(
      "https://discord.com/api/v10/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: DISCORD_CLIENT_ID,
          client_secret: DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri
        })
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      throw new Error("Discord login could not be completed.");
    }

    const userResponse = await fetch(
      "https://discord.com/api/v10/users/@me",
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`
        }
      }
    );

    const user = await userResponse.json();

    if (!userResponse.ok || !user.id) {
      throw new Error("Could not retrieve your Discord account.");
    }

    // Confirm the person is actually a member of the server.
    const memberResponse = await fetch(
      `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${user.id}`,
      {
        headers: {
          Authorization: `Bot ${BOT_TOKEN}`
        }
      }
    );

    if (memberResponse.status === 404) {
      return res.status(403).send(
        page("Join Server", `
          <div class="status">🔒</div>
          <h1>Join ClutchWare First</h1>
          <p>You must join our Discord server before you can verify.</p>
          <a class="button" href="https://discord.com/channels/${GUILD_ID}">OPEN DISCORD</a>
        `)
      );
    }

    if (!memberResponse.ok) {
      throw new Error("The bot could not check your server membership.");
    }

    // Give the verified role.
    const roleResponse = await fetch(
      `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${user.id}/roles/${VERIFIED_ROLE_ID}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bot ${BOT_TOKEN}`
        }
      }
    );

    if (!roleResponse.ok) {
      const error = await roleResponse.text();
      console.error("Role assignment failed:", roleResponse.status, error);
      throw new Error("The verified role could not be assigned. Please contact server support.");
    }

    return res.send(
      page("Verified", `
        <div class="status">💜</div>
        <h1>Successfully Verified!</h1>
        <p>Welcome to ClutchWare, ${escapeHtml(user.global_name || user.username)}.</p>
        <p>Your CW-verified role has been assigned. You can now return to Discord.</p>
        <a class="button" href="https://discord.com/channels/${GUILD_ID}">RETURN TO DISCORD</a>
      `)
    );

  } catch (error) {
    console.error("Verification error:", error);

    return res.status(500).send(
      page("Error", `
        <h1>Something Went Wrong</h1>
        <p>${escapeHtml(error.message)}</p>
        <a class="button" href="/">TRY AGAIN</a>
      `)
    );
  }
});

app.listen(PORT, () => {
  console.log("💜 CLUTCHWARE VERIFICATION WEBSITE ONLINE!");
  console.log(`Listening on port ${PORT}`);
});
