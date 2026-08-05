const WebSocket = require('ws');
const http = require('http');
const { LiveChat } = require('youtube-chat');

// Crear un servidor HTTP básico (Render lo necesita para no apagar el servicio)
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Servidor WebSocket de YouTube Live Activo');
});

const wss = new WebSocket.Server({ server });

// Guardaremos los chats activos para no abrir múltiples conexiones al mismo video
const activeChats = new Map(); 

wss.on('connection', (ws) => {
    let currentVideoId = null;

    ws.on('message', async (message) => {
        try {
            const data = JSON.parse(message);

            if (data.action === 'join' && data.videoId) {
                currentVideoId = data.videoId;
                
                // Si este directo no está siendo rastreado aún, lo iniciamos
                if (!activeChats.has(currentVideoId)) {
                    const liveChat = new LiveChat({ liveId: currentVideoId });
                    
                    // Lista de clientes conectados a ESTE video
                    const clients = new Set();
                    clients.add(ws);
                    
                    activeChats.set(currentVideoId, { liveChat, clients });

                    liveChat.on('chat', (chatItem) => {
                        // Formatear el mensaje (youtube-chat separa texto y emojis en arrays)
                        const messageText = chatItem.message.map(m => m.text || '').join('');
                        
                        const payload = JSON.stringify({
                            type: 'chat',
                            author: chatItem.author.name,
                            text: messageText,
                            image: chatItem.author.thumbnail ? chatItem.author.thumbnail.url : '',
                            isMod: chatItem.isModerator,
                            raw: chatItem // El JSON completo para tu bloque de datos crudos
                        });

                        // Enviar el mensaje solo a los usuarios conectados a este directo
                        activeChats.get(currentVideoId).clients.forEach(client => {
                            if (client.readyState === WebSocket.OPEN) {
                                client.send(payload);
                            }
                        });
                    });

                    liveChat.on('error', (err) => console.log('Error en chat:', err));
                    await liveChat.start();
                    
                } else {
                    // Si ya existe, simplemente añadimos a este usuario a la "sala"
                    activeChats.get(currentVideoId).clients.add(ws);
                }
            }
        } catch (e) {
            console.log('Error procesando mensaje:', e);
        }
    });

    ws.on('close', () => {
        // Limpiar al usuario cuando se desconecta
        if (currentVideoId && activeChats.has(currentVideoId)) {
            const chatData = activeChats.get(currentVideoId);
            chatData.clients.delete(ws);
            
            // Si ya no hay nadie escuchando este directo, detenemos el rastreador para ahorrar recursos
            if (chatData.clients.size === 0) {
                chatData.liveChat.stop();
                activeChats.delete(currentVideoId);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Servidor iniciado en el puerto ${PORT}`);
});
