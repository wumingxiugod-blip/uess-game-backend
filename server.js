const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors()); // 允許你的 GitHub Pages 前端連線過來

const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: "*" }
});

// 遊戲狀態與正確答案全部鎖在伺服器端
let gameState = resetGame();
let players = { A: null, B: null };

function resetGame() {
    return {
        status: 'waiting',
        turn: 'A',
        min: 0,
        max: 100,
        target: Math.floor(Math.random() * 99) + 1, // 答案在此，不往外傳
        lastAction: '等待玩家加入...',
        winner: null
    };
}

// 剔除機密資訊後再廣播給前端
function getPublicState() {
    const { target, ...publicState } = gameState; 
    return publicState;
}

io.on('connection', (socket) => {
    let role = 'viewer';
    
    // 分配座位
    if (!players.A) { 
        role = 'A'; players.A = socket.id; 
    } else if (!players.B) { 
        role = 'B'; players.B = socket.id; 
    }

    socket.emit('role', role);

    if (players.A && players.B && gameState.status === 'waiting') {
        gameState.status = 'playing';
        gameState.lastAction = '遊戲開始！輪到 玩家 A';
    }

    // 發送初始狀態給剛連線的人 (沒有 target)
    socket.emit('update', getPublicState());

    // 接收玩家的猜測
    socket.on('guess', (num) => {
        if (gameState.status !== 'playing') return;
        // 防作弊：檢查是否真的輪到該玩家
        if ((role === 'A' && gameState.turn !== 'A') || (role === 'B' && gameState.turn !== 'B')) return;
        // 防作弊：檢查數字範圍
        if (typeof num !== 'number' || num <= gameState.min || num >= gameState.max) return;

        let nextTurn = role === 'A' ? 'B' : 'A';

        // 核心判定邏輯在伺服器執行
        if (num === gameState.target) {
            gameState.status = 'finished';
            gameState.winner = role;
            gameState.lastAction = `玩家 ${role} 猜中了數字 ${num}！遊戲結束。`;
        } else if (num < gameState.target) {
            gameState.min = num;
            gameState.turn = nextTurn;
            gameState.lastAction = `玩家 ${role} 猜了 ${num} (太小了)。輪到玩家 ${nextTurn}`;
        } else {
            gameState.max = num;
            gameState.turn = nextTurn;
            gameState.lastAction = `玩家 ${role} 猜了 ${num} (太大了)。輪到玩家 ${nextTurn}`;
        }
        
        // 廣播更新後的狀態給所有人
        io.emit('update', getPublicState());
    });

    socket.on('restart', () => {
        gameState = resetGame();
        if (players.A && players.B) {
            gameState.status = 'playing';
            gameState.lastAction = '遊戲由玩家重新開始！輪到 玩家 A';
        }
        io.emit('update', getPublicState());
    });

    socket.on('disconnect', () => {
        if (players.A === socket.id) players.A = null;
        if (players.B === socket.id) players.B = null;
        // 兩人都離開就重置房間
        if (!players.A && !players.B) gameState = resetGame();
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`伺服器運作中: Port ${PORT}`);
});