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
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; background: #08080d; color: white; font-family: Arial, sans-serif; }
.card { width: 100%; max-width: 460px; padding: 42px 30px; text-align: center; background: #11111b; border: 1px solid #34204f; border-radius: 18px; box-shadow: 0 0 45px #8b5cf622; }
.logo { color: #a78bfa; font-size: 34px; font-weight: 900; letter-spacing: 3px; }
h1 { font-size: 26px; margin: 24px 0 12px; }
p { color: #aaa7b8; line-height: 1.6; }
.button { display: block; margin-top: 28px; padding: 16px; border-radius: 9px; background: #8b5cf6; color: white; text-decoration: none; font-weight: bold; transition: .2s; }
.button:hover { background: #7543df; }
.footer { margin-top: 30px; color: #716b80; font-size: 12px; letter-spacing: 2px; }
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

    const roleResponse = await fetch(
      `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${user.id}/roles/${VERIFIED_ROLE_ID}`,
      {
        method: "PUT",
        headers: { Authorization: `Bot ${BOT_TOKEN}` }
      }
    );

    if (!roleResponse.ok) {
      const error = await roleResponse.text();
      console.error("Role assignment failed:", roleResponse.status, error);
      throw new Error("The verified role could not be assigned. Please contact server support.");
    }

    return res.send(page("Verified", `
      <div class="status">💜</div>
      <h1>Successfully Verified!</h1>
      <p>Welcome to ClutchWare, ${escapeHtml(user.global_name || user.username)}.</p>
      <p>Your CW-verified role has been assigned. You can now return to Discord.</p>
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
      "Once completed, your **CW-verified** role will be added automatically."
    )
    .addFields({
      name: "How to verify",
      value: "1. Click **Verify Now** below.\n2. Log in with Discord.\n3. Receive your **CW-verified** role."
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
