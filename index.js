const { WebcastPushConnection } = require('tiktok-live-connector');
const { Rcon } = require('rcon-client');
const http = require('http');
const axios = require('axios');

// 變數與組態配置 (優先讀取環境變數)
const tiktokUsername = process.env.TIKTOK_USER || "placeholder_user";
const rconConfig = {
    host: process.env.RCON_HOST || "mc",
    port: parseInt(process.env.RCON_PORT) || 25575,
    password: process.env.RCON_PASS,
};

const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK;
const SERVER_PUBLIC_IP = process.env.SERVER_PUBLIC_IP || "localhost";
const DASHBOARD_URL = process.env.DASHBOARD_URL || "http://localhost:3000";

if (!process.env.TIKTOK_USER || !process.env.RCON_PASS) {
    console.error("啟動失敗：環境變數缺少 TIKTOK_USER 或 RCON_PASS，請檢查 .env 設定。");
    process.exit(1);
}

let liveStatus = { connected: false };
let mcStatus = { connected: false };
let likeGoalCounter = 0;
const LIKE_TARGET = 500;
const COOLDOWN_TIME = 3000;
let lastCommandTime = 0;
let lastPlayers = [];

const tiktokConn = new WebcastPushConnection(tiktokUsername, {
    enableExtendedGiftInfo: true,
    clientConfig: { appId: 1233 }
});
const rcon = new Rcon(rconConfig);

const COLORS = { SUCCESS: 3066993, INFO: 3447003, WARNING: 15105570, DANGER: 15158332 };

// Discord 通知發送
async function sendDiscordEmbed({ title, description, color, fields = [], thumb = "" }) {
    if (!DISCORD_WEBHOOK) return;
    try {
        const finalFields = [
            { name: "儀表板", value: `[點此查看](${DASHBOARD_URL})`, inline: false },
            { name: "伺服器地址", value: `\`${SERVER_PUBLIC_IP}\``, inline: false },
            ...fields.map(f => ({ name: f.name, value: `\`${f.value}\``, inline: true }))
        ];

        await axios.post(DISCORD_WEBHOOK, {
            embeds: [{
                author: { name: "Minecraft Server Monitor" },
                title: title,
                description: description || "",
                color: color,
                fields: finalFields,
                thumbnail: thumb ? { url: thumb } : null,
                timestamp: new Date()
            }]
        });
    } catch (err) {
        console.error("Discord webhook fail:", err.message);
    }
}

// 監控伺服器人數與事件變更
async function monitorServerEvents() {
    if (!mcStatus.connected) return;
    try {
        const listRes = await rcon.send("list");
        const parts = listRes.split(":");
        const playerListStr = parts.length > 1 ? parts[1] : "";
        const currentPlayers = playerListStr.split(",")
            .map(p => p.trim())
            .filter(p => p !== "");

        // 玩家進入
        for (const player of currentPlayers) {
            if (!lastPlayers.includes(player)) {
                await sendDiscordEmbed({
                    title: "玩家上線",
                    description: `玩家 **${player}** 已加入伺服器`,
                    color: COLORS.SUCCESS,
                    thumb: `https://minotar.net/helm/${player}/100.png`,
                    fields: [
                        { name: "線上人數", value: `${currentPlayers.length} / 20`, inline: true },
                        { name: "連線狀態", value: "Online", inline: true }
                    ]
                });
            }
        }

        // 玩家離開
        for (const player of lastPlayers) {
            if (!currentPlayers.includes(player)) {
                await sendDiscordEmbed({
                    title: "玩家下線",
                    description: `玩家 **${player}** 離開了伺服器`,
                    color: COLORS.DANGER,
                    thumb: `https://minotar.net/helm/${player}/100.png`,
                    fields: [
                        { name: "線上人數", value: `${currentPlayers.length} / 20`, inline: true },
                        { name: "連線狀態", value: "Offline", inline: true }
                    ]
                });
            }
        }

        lastPlayers = currentPlayers;
    } catch (e) {
        if (mcStatus.connected) {
            mcStatus.connected = false;
            await sendDiscordEmbed({
                title: "伺服器連線中斷",
                description: "RCON 連線遺失，嘗試重新建立連線...",
                color: COLORS.WARNING
            });
        }
    }
}

// 連線邏輯
async function connectRcon() {
    try {
        console.log("Connecting to RCON...");
        await rcon.connect();
        mcStatus.connected = true;
        console.log("RCON connected successfully");
    } catch (e) {
        console.log(`RCON connection failed: ${e.message}. Retry in 5s...`);
        mcStatus.connected = false;
        setTimeout(connectRcon, 5000);
    }
}

async function connectTikTok() {
    try {
        console.log(`Connecting to TikTok Live: ${tiktokUsername}`);
        await tiktokConn.connect();
        liveStatus.connected = true;
        console.log("TikTok Live connected");
    } catch (e) {
        if (e.message.includes("isn't online")) {
            console.warn("Target user is currently offline.");
            liveStatus.connected = false;
        } else {
            console.error("TikTok connection error:", e.message);
        }
    }
}

tiktokConn.on('disconnected', () => {
    console.log("TikTok connection disconnected.");
    liveStatus.connected = false;
});

rcon.on('error', (err) => {
    console.error("RCON socket error:", err.message);
    mcStatus.connected = false;
    connectRcon();
});

// 初始化與直播事件綁定
async function initConnections() {
    setInterval(monitorServerEvents, 5000);

    connectRcon();
    connectTikTok();

    // 追隨事件
    tiktokConn.on('follow', (data) => {
        const userName = data.uniqueId;
        rcon.send(`execute at @a run summon lightning_bolt ~ ~ ~`).catch(() => { });
        rcon.send(`say Welcome new follower: ${userName}`).catch(() => { });
        rcon.send(`effect give @a minecraft:glowing 10 1`).catch(() => { });
    });

    // 送禮事件
    tiktokConn.on('gift', (data) => {
        if (data.repeatEnd) {
            const userName = data.uniqueId;
            if (data.giftName === 'Rose' || data.diamondCount === 1) {
                rcon.send(`effect give @a minecraft:blindness 5 1`).catch(() => { });
                const tx = Math.random() * 10 - 5;
                const tz = Math.random() * 10 - 5;
                rcon.send(`execute at @a run tp @a ~${tx} ~ ~${tz}`).catch(() => { });
                rcon.send(`say Thanks for the rose, ${userName}`).catch(() => { });
            }
            else if (data.diamondCount >= 100) {
                rcon.send(`effect give @a minecraft:weakness 10 255`).catch(() => { });
                rcon.send(`execute at @a run summon creeper ~ ~1 ~ {powered:1,Fuse:20}`).catch(() => { });
                rcon.send(`execute at @a run summon tnt ~ ~ ~ {Fuse:10}`).catch(() => { });
            }
        }
    });

    // 聊天室關鍵字指令
    tiktokConn.on('chat', (data) => {
        const comment = data.comment.toLowerCase();
        const now = Date.now();
        if (now - lastCommandTime < COOLDOWN_TIME) return;

        if (comment === 'gg') {
            const angle = Math.random() * Math.PI * 2;
            const dist = 5;
            const dx = Math.cos(angle) * dist;
            const dz = Math.sin(angle) * dist;
            rcon.send(`execute at @a run summon zombie ~${dx.toFixed(1)} ~ ~${dz.toFixed(1)} {ArmorItems:[{},{},{},{id:"minecraft:iron_helmet",Count:1}]}`).catch(() => { });
            lastCommandTime = now;
        }
        else if (comment === 'big') {
            rcon.send('scale set 10 @a').catch(() => { });
            setTimeout(() => rcon.send('scale reset @a').catch(() => { }), 20000);
            lastCommandTime = now;
        }
        else if (comment === 'small') {
            rcon.send('scale set 0.3 @a').catch(() => { });
            setTimeout(() => rcon.send('scale reset @a').catch(() => { }), 20000);
            lastCommandTime = now;
        }
    });

    // 點讚事件
    tiktokConn.on('like', (data) => {
        likeGoalCounter += data.likeCount;
        if (likeGoalCounter >= LIKE_TARGET) {
            likeGoalCounter = 0;
            rcon.send(`execute at @a run summon creeper ~ ~3 ~ {Fuse:40}`).catch(() => { });
            rcon.send(`say Like goal reached! Summoning threat...`).catch(() => { });
        }
    });
}

// 啟動 API 與網頁服務
http.createServer((req, res) => {
    if (req.url === '/api/stats') {
        const memoryUsage = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(0);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        return res.end(JSON.stringify({
            online: mcStatus.connected,
            playerCount: lastPlayers.length,
            maxPlayers: 20,
            version: "1.21.1",
            ram: memoryUsage + "MB",
            live: liveStatus.connected,
            uptime: Math.floor(process.uptime() / 60) + "m",
            lastUpdate: new Date().toLocaleTimeString('zh-TW', { hour12: false })
        }));
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
        <!DOCTYPE html>
        <html lang="zh-TW">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Server Monitor</title>
            <script src="https://cdn.tailwindcss.com"></script>
        </head>
        <body class="bg-slate-900 text-slate-100 font-sans min-h-screen flex items-center justify-center p-4">
            <div class="w-full max-w-md bg-slate-800 rounded-xl p-6 shadow-xl border border-slate-700">
                
                <div class="flex justify-between items-center mb-6">
                    <div>
                        <h1 class="text-xl font-bold text-white">Server Dashboard</h1>
                        <div class="flex items-center gap-2 mt-1 text-xs">
                            <span id="status-tag" class="px-2 py-0.5 rounded bg-slate-700 text-slate-400 font-semibold uppercase">Checking</span>
                            <span id="last-update" class="text-slate-500">--:--:--</span>
                        </div>
                    </div>
                    <div id="live-dot" class="w-3 h-3 rounded-full bg-slate-600"></div>
                </div>

                <div onclick="copyIP()" class="mb-6 bg-slate-900 hover:bg-slate-950 p-4 rounded-lg border border-slate-700 cursor-pointer transition-colors">
                    <p class="text-xs text-slate-400 font-medium mb-1">Server IP (Click to copy)</p>
                    <p id="ip-text" class="text-sm font-mono text-cyan-400">${SERVER_PUBLIC_IP}</p>
                </div>

                <div class="grid grid-cols-2 gap-4 mb-6 text-sm">
                    <div class="bg-slate-900/50 p-3 rounded-lg border border-slate-700/50">
                        <p class="text-xs text-slate-500 mb-1">Players</p>
                        <p class="font-semibold font-mono text-base" id="val-players">--</p>
                    </div>
                    <div class="bg-slate-900/50 p-3 rounded-lg border border-slate-700/50">
                        <p class="text-xs text-slate-500 mb-1">Version</p>
                        <p class="font-semibold font-mono text-base" id="val-version">--</p>
                    </div>
                    <div class="bg-slate-900/50 p-3 rounded-lg border border-slate-700/50">
                        <p class="text-xs text-slate-500 mb-1">Uptime</p>
                        <p class="font-semibold font-mono text-base" id="val-uptime">--</p>
                    </div>
                    <div class="bg-slate-900/50 p-3 rounded-lg border border-slate-700/50">
                        <p class="text-xs text-slate-500 mb-1">Memory</p>
                        <p class="font-semibold font-mono text-base" id="val-ram">--</p>
                    </div>
                </div>

                <div class="text-center text-xs text-slate-500">
                    <p>PopJ0ker Controller Server</p>
                </div>
            </div>

            <script>
                async function fetchStats() {
                    try {
                        const res = await fetch('/api/stats');
                        const d = await res.json();
                        
                        const tag = document.getElementById('status-tag');
                        if(d.online) {
                            tag.innerText = "Running";
                            tag.className = "px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-semibold uppercase";
                        } else {
                            tag.innerText = "Offline";
                            tag.className = "px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 font-semibold uppercase";
                        }

                        document.getElementById('val-players').innerText = d.playerCount + ' / ' + d.maxPlayers;
                        document.getElementById('val-version').innerText = d.version;
                        document.getElementById('val-uptime').innerText = d.uptime;
                        document.getElementById('val-ram').innerText = d.ram;
                        document.getElementById('last-update').innerText = d.lastUpdate;

                        const dot = document.getElementById('live-dot');
                        if(d.live) {
                            dot.className = "w-3 h-3 rounded-full bg-rose-500 animate-pulse";
                        } else {
                            dot.className = "w-3 h-3 rounded-full bg-slate-600";
                        }
                    } catch (e) {
                        console.error("Fetch failed");
                    }
                }

                function copyIP() {
                    const text = document.getElementById('ip-text').innerText;
                    navigator.clipboard.writeText(text);
                    alert("IP Copied!");
                }

                setInterval(fetchStats, 3000);
                fetchStats();
            </script>
        </body>
        </html>
    `);
}).listen(3000);

// 安全關閉處理
process.on('SIGINT', async () => {
    console.log("Shutting down controller...");
    await sendDiscordEmbed({ title: "System Offline", description: "Controller system has been terminated.", color: COLORS.DANGER });
    process.exit(0);
});

initConnections();