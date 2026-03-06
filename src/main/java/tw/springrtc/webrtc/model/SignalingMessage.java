package tw.springrtc.webrtc.model;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class SignalingMessage {

    /**
     * Message type: join | leave | offer | answer | ice-candidate
     */
    private String type;

    /** Room identifier */
    private String roomId;

    /** Sender's client ID */
    private String senderId;

    /** Target client ID (null = broadcast to room) */
    private String targetId;

    /** Payload: SDP string or ICE candidate object */
    private Object data;
}
