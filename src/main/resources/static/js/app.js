/**
 * WebRTC Video Room — app.js
 *
 * Signaling flow (via Spring STOMP WebSocket):
 *   Client → /app/signal          (send to server)
 *   Server → /topic/room/{roomId} (broadcast to room)
 *
 * Message types:
 *   join          — announce presence in room
 *   leave         — announce departure
 *   offer         — SDP offer (from initiator to new joiner)
 *   answer        — SDP answer (response to offer)
 *   ice-candidate — ICE candidate exchange
 */

const ICE_SERVERS = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

// ── Parse URL params ──────────────────────────────────────────────────────────
const params   = new URLSearchParams(window.location.search);
const ROOM_ID  = params.get('roomId')  || 'default';
const USER_NAME = params.get('userName') || 'Guest';
const CLIENT_ID = Math.random().toString(36).substring(2, 10);

// ── State ─────────────────────────────────────────────────────────────────────
let stompClient  = null;
let localStream  = null;
let peers        = {};   // peerId → RTCPeerConnection
let audioEnabled = true;
let videoEnabled = true;

// ── UI helpers ────────────────────────────────────────────────────────────────
const grid      = document.getElementById('videoGrid');
const statusBar = document.getElementById('statusBar');

document.getElementById('roomInfo').textContent = `房間: ${ROOM_ID}  |  您: ${USER_NAME}`;

function setStatus(msg) {
    statusBar.textContent = msg;
}

function addVideoTile(id, stream, label, isLocal = false) {
    let tile = document.getElementById('tile-' + id);
    if (!tile) {
        tile = document.createElement('div');
        tile.className = 'video-tile' + (isLocal ? '' : ' remote');
        tile.id = 'tile-' + id;

        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        if (isLocal) video.muted = true;

        const lbl = document.createElement('div');
        lbl.className = 'label';
        lbl.textContent = label;

        tile.appendChild(video);
        tile.appendChild(lbl);
        grid.appendChild(tile);
    }
    tile.querySelector('video').srcObject = stream;
}

function removeVideoTile(id) {
    const tile = document.getElementById('tile-' + id);
    if (tile) tile.remove();
}

// ── Camera / Mic controls ─────────────────────────────────────────────────────
function toggleMute() {
    audioEnabled = !audioEnabled;
    localStream.getAudioTracks().forEach(t => t.enabled = audioEnabled);
    const btn = document.getElementById('muteBtn');
    btn.textContent = audioEnabled ? '靜音' : '取消靜音';
    btn.classList.toggle('off', !audioEnabled);
}

function toggleCamera() {
    videoEnabled = !videoEnabled;
    localStream.getVideoTracks().forEach(t => t.enabled = videoEnabled);
    const btn = document.getElementById('cameraBtn');
    btn.textContent = videoEnabled ? '關閉鏡頭' : '開啟鏡頭';
    btn.classList.toggle('off', !videoEnabled);
}

// ── Signaling ─────────────────────────────────────────────────────────────────
function sendSignal(type, targetId, data = null) {
    stompClient.send('/app/signal', {}, JSON.stringify({
        type,
        roomId: ROOM_ID,
        senderId: CLIENT_ID,
        targetId,
        data
    }));
}

// ── Peer connection factory ───────────────────────────────────────────────────
function createPeerConnection(peerId) {
    const pc = new RTCPeerConnection(ICE_SERVERS);

    // Send local tracks to the peer
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    // Relay ICE candidates through the signaling server
    pc.onicecandidate = ({ candidate }) => {
        if (candidate) {
            sendSignal('ice-candidate', peerId, candidate);
        }
    };

    // Render remote stream when tracks arrive
    pc.ontrack = ({ streams }) => {
        const remoteStream = streams[0];
        const peerName = peers[peerId]?.name || peerId.substring(0, 6);
        addVideoTile(peerId, remoteStream, peerName);
    };

    pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        setStatus(`[${peerId.substring(0, 6)}] 連線狀態: ${state}`);
        if (state === 'disconnected' || state === 'failed' || state === 'closed') {
            cleanupPeer(peerId);
        }
    };

    return pc;
}

function cleanupPeer(peerId) {
    if (peers[peerId]) {
        peers[peerId].pc.close();
        delete peers[peerId];
    }
    removeVideoTile(peerId);
}

// ── Incoming signaling messages ───────────────────────────────────────────────
async function handleMessage(raw) {
    const msg = JSON.parse(raw.body);

    // Ignore own messages
    if (msg.senderId === CLIENT_ID) return;

    switch (msg.type) {
        case 'join':
            // A new peer joined — we initiate the offer
            setStatus(`${msg.data} 加入房間，正在建立連線...`);
            await initiateOffer(msg.senderId, msg.data);
            break;

        case 'offer':
            if (msg.targetId && msg.targetId !== CLIENT_ID) return;
            await handleOffer(msg.senderId, msg.data);
            break;

        case 'answer':
            if (msg.targetId && msg.targetId !== CLIENT_ID) return;
            await handleAnswer(msg.senderId, msg.data);
            break;

        case 'ice-candidate':
            if (msg.targetId && msg.targetId !== CLIENT_ID) return;
            await handleIceCandidate(msg.senderId, msg.data);
            break;

        case 'leave':
            setStatus(`${msg.data} 離開了房間`);
            cleanupPeer(msg.senderId);
            break;
    }
}

async function initiateOffer(peerId, peerName) {
    const pc = createPeerConnection(peerId);
    peers[peerId] = { pc, name: peerName };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    sendSignal('offer', peerId, offer);
}

async function handleOffer(senderId, offer) {
    const pc = createPeerConnection(senderId);
    peers[senderId] = { pc, name: senderId.substring(0, 6) };

    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sendSignal('answer', senderId, answer);
}

async function handleAnswer(senderId, answer) {
    const entry = peers[senderId];
    if (!entry) return;
    await entry.pc.setRemoteDescription(new RTCSessionDescription(answer));
}

async function handleIceCandidate(senderId, candidate) {
    const entry = peers[senderId];
    if (!entry || !candidate) return;
    try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (e) {
        console.warn('ICE candidate error:', e);
    }
}

// ── Leave room ────────────────────────────────────────────────────────────────
function leaveRoom() {
    sendSignal('leave', null, USER_NAME);
    Object.keys(peers).forEach(cleanupPeer);
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    if (stompClient) stompClient.disconnect();
    window.location.href = '/';
}

// ── Main bootstrap ────────────────────────────────────────────────────────────
async function init() {
    // 1. Acquire local media
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    } catch (err) {
        alert('無法取得攝影機/麥克風權限: ' + err.message);
        return;
    }
    addVideoTile('local', localStream, `${USER_NAME} (我)`, true);

    // 2. Connect STOMP WebSocket
    const socket = new SockJS('/ws');
    stompClient = Stomp.over(socket);
    stompClient.debug = null; // suppress debug logs

    stompClient.connect({}, () => {
        setStatus('已連線到伺服器，正在加入房間...');

        // Subscribe to room topic
        stompClient.subscribe(`/topic/room/${ROOM_ID}`, handleMessage);

        // Announce presence
        sendSignal('join', null, USER_NAME);
        setStatus(`已加入房間 ${ROOM_ID}`);
    }, err => {
        setStatus('WebSocket 連線失敗: ' + err);
    });
}

window.addEventListener('beforeunload', leaveRoom);
init();
