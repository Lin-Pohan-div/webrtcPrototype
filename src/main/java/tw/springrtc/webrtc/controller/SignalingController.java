package tw.springrtc.webrtc.controller;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

import tw.springrtc.webrtc.model.SignalingMessage;

@Controller
public class SignalingController {

    @Autowired
    private SimpMessagingTemplate messagingTemplate;

    /**
     * Receives all WebRTC signaling messages from clients and
     * broadcasts them to the target room topic.
     *
     * Client sends to: /app/signal
     * Server forwards to: /topic/room/{roomId}
     */
    @MessageMapping("/signal")
    public void handleSignal(SignalingMessage message) {
        String destination = "/topic/room/" + message.getRoomId();
        messagingTemplate.convertAndSend(destination, message);
    }
}
