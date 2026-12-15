require("dotenv").config();

const express = require("express");
const crypto = require("crypto");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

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
  console.error("Missing required environment variables.");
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
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
* { box-sizing: border-box; }
:root { color-scheme: dark; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 28px 18px; overflow-x: hidden; background: linear-gradient(180deg, rgba(5, 3, 12, .48), rgba(5, 3, 12, .72)), url("https://raw.githubusercontent.com/ClutchWare12/CW-Verification-Website/main/cw-purple-black-anime-wallpaper-image-1-cc5264.jpg") center center / cover fixed no-repeat, #07070c; color: #fff; font-family: Inter, Arial, sans-serif; }
body:before, body:after { content: ""; position: fixed; width: 340px; height: 340px; border: 1px solid #a78bfa18; border-radius: 50%; pointer-events: none; }
body:before { top: -190px; right: -100px; box-shadow: 0 0 0 35px #a78bfa08, 0 0 0 70px #a78bfa06; }
body:after { bottom: -220px; left: -120px; box-shadow: 0 0 0 35px #a78bfa08, 0 0 0 70px #a78bfa06; }
.card { position: relative; width: 100%; max-width: 560px; padding: 48px 42px 34px; text-align: center; background: linear-gradient(145deg, #171421f5, #0e0d16f5); border: 1px solid #8b5cf64a; border-radius: 26px; box-shadow: 0 28px 100px #0009, 0 0 65px #8b5cf61c, inset 0 1px #ffffff12; backdrop-filter: blur(18px); }
.logo { display: inline-flex; width: 68px; height: 68px; align-items: center; justify-content: center; border-radius: 20px; color: white; font-size: 27px; font-weight: 900; letter-spacing: -1px; background: linear-gradient(145deg, #a78bfa, #6d28d9); box-shadow: 0 10px 35px #8b5cf655, inset 0 1px #ffffff55; }
.eyebrow { margin: 24px 0 0; color: #b9a5ff; font-size: 11px; font-weight: 800; letter-spacing: 3px; text-transform: uppercase; }
h1 { margin: 13px 0 12px; font-size: clamp(28px, 6vw, 39px); line-height: 1.12; letter-spacing: -1.5px; }
p { color: #aaa6b8; line-height: 1.75; font-size: 14px; }
.button { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 30px; padding: 17px 20px; border: 1px solid #c4b5fd55; border-radius: 13px; background: linear-gradient(100deg, #8b5cf6, #6d35d4); color: white; text-decoration: none; font-weight: 800; font-size: 14px; letter-spacing: .3px; box-shadow: 0 12px 30px #7c3aed3d; transition: transform .2s, box-shadow .2s, filter .2s; }
.button:hover { transform: translateY(-2px); filter: brightness(1.12); box-shadow: 0 16px 38px #7c3aed66; }
.features { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 26px; }
.feature { padding: 13px 7px; border: 1px solid #ffffff12; border-radius: 12px; background: #ffffff06; color: #c9c3d6; font-size: 11px; font-weight: 600; }
.feature span { display: block; margin-bottom: 7px; font-size: 17px; }
.footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #ffffff10; color: #777184; font-size: 10px; font-weight: 700; letter-spacing: 2px; }
.status { font-size: 54px; filter: drop-shadow(0 0 18px #a78bfa88); }
@media (max-width: 480px) { .card { padding: 36px 22px 26px; border-radius: 21px; } .features { gap: 7px; } .feature { font-size: 10px; } }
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
    <div class="eyebrow">CLUTCHWARE COMMUNITY</div>
    <h1>Unlock your<br>ClutchWare access.</h1>
    <p>One quick, secure Discord check and you're in. Verify your account to unlock the community and receive your member roles automatically.</p>
    <a class="button" href="/auth/discord"><span>✦</span> VERIFY WITH DISCORD <span>→</span></a>
    <div class="features">
      <div class="feature"><span>🔒</span>Secure login</div>
      <div class="feature"><span>⚡</span>Instant roles</div>
      <div class="feature"><span>💜</span>Community access</div>
    </div>
  `);
}

app.get("/", (req, res) => res.send(homePage()));

app.get("/auth/discord", (req, res) => {
  const state = crypto.randomBytes(32).toString("hex");
  pendingStates.set(state, Date.now());

  const cleanup = setTimeout(() => pendingStates.delete(state), 10 * 60 * 1000);
  if (cleanup.unref) cleanup.unref();

  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify",
    state
  });

  res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
});

app.get("/callback", async (req, res) => {
  const { code, state } = req.query;

  if (!code || !state || typeof state !== "string") {
    return res.status(400).send(page("Error", "<h1>Verification failed</h1><p>Invalid verification request. Please try again.</p>"));
  }

  const created = pendingStates.get(state);
  if (!created || Date.now() - created > 10 * 60 * 1000) {
    return res.status(400).send(page("Expired", "<h1>Link expired</h1><p>Please return to the verification page and try again.</p>"));
  }
  pendingStates.delete(state);

  try {
    const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri
      })
    });

    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("Discord OAuth token exchange failed:", tokenResponse.status, tokenData);
      throw new Error("Discord login could not be completed.");
    }

    const userResponse = await fetch("https://discord.com/api/v10/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const user = await userResponse.json();

    if (!userResponse.ok || !user.id) {
      console.error("Discord user lookup failed:", userResponse.status, user);
      throw new Error("Could not retrieve your Discord account.");
    }

    const memberResponse = await fetch(
      `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${user.id}`,
      { headers: { Authorization: `Bot ${BOT_TOKEN}` } }
    );

    if (memberResponse.status === 404) {
      return res.status(403).send(page("Join Server", `
        <div class="status">🔒</div>
        <h1>Join ClutchWare First</h1>
        <p>You must join our Discord server before you can verify.</p>
        <a class="button" href="https://discord.com/channels/${GUILD_ID}">OPEN DISCORD</a>
      `));
    }

    if (!memberResponse.ok) {
      const error = await memberResponse.text();
      console.error("Server membership check failed:", memberResponse.status, error);
      throw new Error("The bot could not check your server membership.");
    }

    // Give both roles only after Discord has confirmed this member is in the server.
    const roleIds = [VERIFIED_ROLE_ID, "1578183915817009236"];
    for (const roleId of [...new Set(roleIds)]) {
      const roleResponse = await fetch(
        `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${user.id}/roles/${roleId}`,
        {
          method: "PUT",
          headers: { Authorization: `Bot ${BOT_TOKEN}` }
        }
      );

      if (!roleResponse.ok) {
        const error = await roleResponse.text();
        console.error(`Role assignment failed for ${roleId}:`, roleResponse.status, error);
        throw new Error("A verification role could not be assigned. Please contact server support.");
      }
    }

    return res.send(page("Verified", `
      <div class="status">💜</div>
      <h1>Successfully Verified!</h1>
      <p>Welcome to ClutchWare, ${escapeHtml(user.global_name || user.username)}.</p>
      <p>Your CW-verified and CW Member roles have been assigned. You're all set — head back to Discord!</p>
      <a class="button" href="https://discord.com/channels/${GUILD_ID}">RETURN TO DISCORD</a>
    `));
  } catch (error) {
    console.error("Verification error:", error);
    return res.status(500).send(page("Error", `
      <h1>Something Went Wrong</h1>
      <p>${escapeHtml(error.message)}</p>
      <a class="button" href="/">TRY AGAIN</a>
    `));
  }
});

// Discord bot: admins can run /post-verify in the #verify channel.
const bot = new Client({ intents: [GatewayIntentBits.Guilds] });

const verifyCommand = new SlashCommandBuilder()
  .setName("post-verify")
  .setDescription("Post the ClutchWare verification embed in this channel.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

async function startBot() {
  const rest = new REST({ version: "10" }).setToken(BOT_TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(DISCORD_CLIENT_ID, GUILD_ID),
    { body: [verifyCommand.toJSON()] }
  );

  await bot.login(BOT_TOKEN);
}

bot.once("ready", () => {
  console.log(`💜 CLUTCHWARE VERIFICATION BOT ONLINE: ${bot.user.tag}`);
});

bot.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "post-verify") return;

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({
      content: "Only server administrators can post the verification panel.",
      flags: MessageFlags.Ephemeral
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0x8B5CF6)
    .setTitle("🔒 CLUTCHWARE VERIFICATION")
    .setDescription(
      "Welcome to **ClutchWare**!\n\n" +
      "To unlock the server, verify your Discord account using the secure website below. " +
      "Once completed, your **CW-verified** and **CW Member** roles will be added automatically."
    )
    .addFields({
      name: "How to verify",
      value: "1. Click **Verify Now** below.\n2. Log in with Discord.\n3. Receive your **CW-verified** and **CW Member** roles."
    })
    .setFooter({ text: "CLUTCHWARE • OFFICIAL VERIFICATION" });

  const button = new ButtonBuilder()
    .setLabel("Verify Now")
    .setStyle(ButtonStyle.Link)
    .setURL(baseUrl);

  const row = new ActionRowBuilder().addComponents(button);

  try {
    await interaction.channel.send({ embeds: [embed], components: [row] });
    await interaction.reply({
      content: "💜 ClutchWare verification panel posted successfully!",
      flags: MessageFlags.Ephemeral
    });
  } catch (error) {
    console.error("Could not post verification panel:", error);
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({
        content: "I couldn't post the panel. Check that the bot has View Channel, Send Messages and Embed Links permissions here.",
        flags: MessageFlags.Ephemeral
      });
    } else {
      await interaction.reply({
        content: "I couldn't post the panel. Check that the bot has View Channel, Send Messages and Embed Links permissions here.",
        flags: MessageFlags.Ephemeral
      });
    }
  }
});

app.listen(PORT, () => {
  console.log("💜 CLUTCHWARE VERIFICATION WEBSITE ONLINE!");
  console.log(`Listening on port ${PORT}`);
});

startBot().catch(error => {
  console.error("Verification bot failed to start:", error);
  process.exit(1);
});
