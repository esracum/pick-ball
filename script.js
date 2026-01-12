const videoElement = document.getElementsByClassName('input_video')[0];
const canvasElement = document.getElementsByClassName('output_canvas')[0];
const canvasCtx = canvasElement.getContext('2d');
const scoreElement = document.getElementById('score');
const statusText = document.getElementById('status-text');
const statusBox = document.getElementById('status-box');

canvasElement.width = 640; canvasElement.height = 480;
const PALETTE = { 
    cyan: '#00ffff', magenta: '#ff00ff', amber: '#FFC200', 
    green: '#00ff00', orange: '#ff8800', red: '#ff0000', darkRed: '#ff3333' 
};

let gameRunning = false;
let score = 0;
let fallingBalls = [];
let caughtBalls = [];
let basketBalls = [];
let gameSpeed = 5.5;
let activeMode = 'NORMAL';
let lastActionTime = 0;
let smoothFinger = { x: 320, y: 240 };
let smoothPalm = { x: 320, y: 240 };
const alpha = 0.22; 

// SİMETRİK MATEMATİKSEL KOORDİNATLAR (Y=15)
const basket = { x: 480, y: 350, width: 140, height: 100 };
const pauseBtnPos = { x: 515, y: 15, w: 110, h: 55 }; 

const speedBtns = [
    { id: 'YAVAS',  x: 165, y: 15, w: 75, h: 35, val: 3,   color: PALETTE.green },
    { id: 'NORMAL', x: 280, y: 15, w: 80, h: 35, val: 5.5, color: PALETTE.orange },
    { id: 'HIZLI',  x: 400, y: 15, w: 75, h: 35, val: 10,  color: PALETTE.red }
];

// DOLAN BAR MANTIĞI
window.onload = () => {
    const fill = document.getElementById('loading-bar-fill');
    const status = document.getElementById('boot-status');
    const btn = document.getElementById('start-btn');
    const border = document.querySelector('.loading-bar-border');
    let progress = 0;
    const interval = setInterval(() => {
        if (progress >= 100) {
            clearInterval(interval);
            status.innerText = "";
            btn.style.display = "block";
            border.style.display = "none";
        } else {
            progress += Math.random() * 5;
            if (progress > 100) progress = 100;
            fill.style.width = progress + "%";
            if(progress > 40) status.innerText = "ALIGNING_TRAFFIC_LOGIC...";
            if(progress > 80) status.innerText = "CALIBRATING_U_RECEPTACLE...";
        }
    }, 30);
};

// KEHRİBAR OBJELER
class Ball {
    constructor(x, y) {
        this.radius = 11; this.x = x || Math.random() * 600 + 20; this.y = y || -20;
        this.color = PALETTE.amber; 
        this.history = []; this.offX = (Math.random()-0.5)*50; this.offY = (Math.random()-0.5)*50;
    }
    draw() {
        this.history.push({x: this.x, y: this.y});
        if (this.history.length > 8) this.history.shift();
        canvasCtx.save();
        for (let i = 0; i < this.history.length; i++) {
            const pos = this.history[i];
            const scale = (i + 1) / this.history.length;
            canvasCtx.beginPath(); canvasCtx.fillStyle = this.color;
            canvasCtx.globalAlpha = scale * 0.4;
            canvasCtx.arc(pos.x, pos.y, this.radius * scale * 1.8, 0, Math.PI * 2); canvasCtx.fill();
        }
        canvasCtx.shadowBlur = 15; canvasCtx.shadowColor = this.color;
        canvasCtx.fillStyle = '#fff'; canvasCtx.beginPath();
        canvasCtx.arc(this.x, this.y, this.radius, 0, Math.PI * 2); canvasCtx.fill();
        canvasCtx.restore();
    }
}

function onResults(results) {
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, 640, 480);
    canvasCtx.translate(640, 0); canvasCtx.scale(-1, 1);
    canvasCtx.globalAlpha = 0.65;
    canvasCtx.drawImage(results.image, 0, 0, 640, 480);
    canvasCtx.restore();

    if (!gameRunning && lastActionTime === 0) return;

    drawHUD();
    basketBalls.forEach(b => b.draw());

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const lm = results.multiHandLandmarks[0];
        const rawF = { x: 640 - (lm[8].x * 640), y: lm[8].y * 480 };
        const rawP = { x: 640 - (lm[9].x * 640), y: lm[9].y * 480 };

        smoothFinger.x = alpha * rawF.x + (1 - alpha) * smoothFinger.x;
        smoothFinger.y = alpha * rawF.y + (1 - alpha) * smoothFinger.y;
        smoothPalm.x = alpha * rawP.x + (1 - alpha) * smoothPalm.x;
        smoothPalm.y = alpha * rawP.y + (1 - alpha) * smoothPalm.y;

        const now = Date.now();

        // KOMUT BUTONU ETKİLEŞİMİ
        if (checkHit(smoothFinger, pauseBtnPos) && now - lastActionTime > 1500) {
            gameRunning = !gameRunning; lastActionTime = now;
            statusText.innerText = gameRunning ? "STOP" : "START";
            statusBox.style.borderColor = gameRunning ? PALETTE.magenta : PALETTE.darkRed;
        }

        if (gameRunning) {
            speedBtns.forEach(btn => {
                if (checkHit(smoothFinger, btn) && activeMode !== btn.id) {
                    gameSpeed = btn.val; activeMode = btn.id;
                    document.getElementById('speed-label').innerText = btn.id;
                    document.getElementById('speed-label').style.color = btn.color;
                    document.getElementById('mode-box').style.borderColor = btn.color;
                }
            });
            updateEngine(smoothPalm);
        }
        drawSkeletalOverlay(lm);
        canvasCtx.fillStyle = "#fff"; canvasCtx.beginPath(); 
        canvasCtx.arc(smoothFinger.x, smoothFinger.y, 6, 0, Math.PI*2); canvasCtx.fill();
    }
}

function checkHit(pt, rect) { return pt.x > rect.x && pt.x < rect.x + rect.w && pt.y > rect.y && pt.y < rect.y + rect.h; }

function drawHUD() {
    canvasCtx.globalAlpha = 1.0;
    
    // --- DİJİTAL HAZNE (U-FORM SEPET) ---
    const x = basket.x, y = basket.y, w = basket.width, h = basket.height;
    canvasCtx.save();
    canvasCtx.strokeStyle = PALETTE.magenta; canvasCtx.lineWidth = 5;
    canvasCtx.shadowBlur = 15; canvasCtx.shadowColor = PALETTE.magenta;
    canvasCtx.beginPath();
    canvasCtx.moveTo(x, y); canvasCtx.lineTo(x, y + h); canvasCtx.lineTo(x + w, y + h); canvasCtx.lineTo(x + w, y);
    canvasCtx.stroke();
    canvasCtx.restore();

    // --- SİMETRİK BUTONLAR ---
    speedBtns.forEach(btn => {
        const sel = activeMode === btn.id;
        const isHover = checkHit(smoothFinger, btn);
        
        canvasCtx.fillStyle = sel ? `${btn.color}33` : "rgba(0,0,0,0.9)";
        canvasCtx.fillRect(btn.x, btn.y, btn.w, btn.h);
        
        canvasCtx.strokeStyle = sel ? btn.color : (isHover ? PALETTE.cyan : "#444");
        canvasCtx.lineWidth = sel ? 4 : 1;
        canvasCtx.strokeRect(btn.x, btn.y, btn.w, btn.h);
        
        canvasCtx.fillStyle = sel ? btn.color : "#999";
        canvasCtx.font = "900 10px Orbitron";
        canvasCtx.textAlign = "center";
        canvasCtx.fillText(btn.id, btn.x + btn.w/2, btn.y + 22);
        canvasCtx.textAlign = "start";
    });
}

function updateEngine(palm) {
    if (Math.random() < 0.08 && fallingBalls.length < 15) fallingBalls.push(new Ball());
    for (let i = fallingBalls.length - 1; i >= 0; i--) {
        let b = fallingBalls[i]; b.y += gameSpeed; b.draw();
        if (Math.hypot(palm.x - b.x, palm.y - b.y) < 55) caughtBalls.push(fallingBalls.splice(i, 1)[0]);
        else if (b.y > 480) fallingBalls.splice(i, 1);
    }
    caughtBalls.forEach(b => { b.x = palm.x + b.offX; b.y = palm.y + b.offY; b.draw(); });
    if (palm.x > basket.x && palm.x < basket.x + basket.width && palm.y > basket.y) {
        caughtBalls.forEach(b => basketBalls.push(new Ball(basket.x + 15 + Math.random()*110, basket.y + 25 + Math.random()*60)));
        score += caughtBalls.length * 10; caughtBalls = [];
        scoreElement.innerText = score.toString().padStart(4, '0');
        if (basketBalls.length > 50) basketBalls.splice(0, 10);
    }
}

function drawSkeletalOverlay(lm) {
    canvasCtx.strokeStyle = "rgba(0, 255, 255, 0.75)"; canvasCtx.lineWidth = 3;
    const conn = [[0,1,2,3,4],[0,5,6,7,8],[0,9,10,11,12],[0,13,14,15,16],[0,17,18,19,20]];
    conn.forEach(p => {
        canvasCtx.beginPath();
        p.forEach((idx, i) => {
            let x = 640 - (lm[idx].x * 640), y = lm[idx].y * 480;
            if(i===0) canvasCtx.moveTo(x,y); else canvasCtx.lineTo(x,y);
        });
        canvasCtx.stroke();
    });
}

document.getElementById('start-btn').onclick = () => { 
    document.getElementById('start-screen').style.display = 'none'; 
    document.getElementById('ui-overlay').style.display = 'flex'; 
    gameRunning = true; lastActionTime = Date.now();
};

const hands = new Hands({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
hands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.75 });
hands.onResults(onResults);
const camera = new Camera(videoElement, { onFrame: async () => { await hands.send({image: videoElement}); }, width: 640, height: 480 });
camera.start();