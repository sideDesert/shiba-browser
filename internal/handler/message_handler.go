package handler

import (
	"net/http"
	"strconv"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/nats"
	"shiba/internal/repository"
	"shiba/internal/service"
)

var (
	nonMember      = failure{repository.ErrMemberNotFound, http.StatusForbidden, "not_member", "you are not a member of this chatroom"}
	missingMessage = failure{repository.ErrMessageNotFound, http.StatusNotFound, "not_found", "message not found"}
)

type MessageHandler struct {
	messageService *service.MessageService
	publisher      *nats.Publisher
}

func NewMessageHandler(messageService *service.MessageService, publisher *nats.Publisher) *MessageHandler {
	return &MessageHandler{
		messageService: messageService,
		publisher:      publisher,
	}
}

func (h *MessageHandler) GetMessages(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	query := r.URL.Query()
	limit, _ := strconv.Atoi(query.Get("limit"))
	cursor := query.Get("cursor")

	page, err := h.messageService.GetMessages(r.Context(), chatroomID, uid, limit, cursor)
	if failed(w, err, nonMember) {
		return
	}

	historyJSON(w, r, page)
}

func (h *MessageHandler) SendMessage(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	input, ok := messageContent(w, r)
	if !ok {
		return
	}

	message, err := h.messageService.SendMessage(r.Context(), chatroomID, uid, input)
	if failed(w, err,
		failure{repository.ErrMessageContext, http.StatusBadRequest, "invalid_message_context", "Check the reply or mentioned members."},
		nonMember,
	) {
		return
	}

	if h.publisher != nil {
		h.publisher.PublishNewMessage(chatroomID, message)
	}

	JSON(w, http.StatusCreated, message)
}

func (h *MessageHandler) EditMessage(w http.ResponseWriter, r *http.Request) {
	uid, messageID, ok := messageRoute(w, r)
	if !ok {
		return
	}

	input, ok := messageContent(w, r)
	if !ok {
		return
	}

	message, err := h.messageService.EditMessage(r.Context(), messageID, uid, input.Content)
	if failed(w, err,
		missingMessage,
		failure{repository.ErrNotMessageOwner, http.StatusForbidden, "forbidden", "you can only edit your own messages"},
	) {
		return
	}

	if h.publisher != nil {
		h.publisher.PublishMessageEdit(message.ChatroomID, message)
	}

	JSON(w, http.StatusOK, message)
}

func (h *MessageHandler) DeleteMessage(w http.ResponseWriter, r *http.Request) {
	uid, messageID, ok := messageRoute(w, r)
	if !ok {
		return
	}

	err := h.messageService.DeleteMessage(r.Context(), messageID, uid)
	if failed(w, err,
		missingMessage,
		failure{repository.ErrNotMessageOwner, http.StatusForbidden, "forbidden", "you can only delete your own messages"},
	) {
		return
	}

	// Note: message is soft deleted so we can still get it
	if h.publisher != nil {
		// We need to get the chatroom ID somehow - for now, just use a simple approach
		// In a real scenario, we'd get this before deleting or pass it through
		h.publisher.PublishMessageDelete(uuid.Nil, messageID) // Will need to fix this
	}

	confirmation(w, "message deleted")
}

func (h *MessageHandler) MarkAsRead(w http.ResponseWriter, r *http.Request) {
	uid, messageID, ok := messageRoute(w, r)
	if !ok {
		return
	}

	err := h.messageService.MarkAsRead(r.Context(), messageID, uid)
	if failed(w, err, missingMessage, nonMember) {
		return
	}

	confirmation(w, "marked as read")
}

func (h *MessageHandler) GetReadReceipts(w http.ResponseWriter, r *http.Request) {
	uid, messageID, ok := messageRoute(w, r)
	if !ok {
		return
	}

	receipts, err := h.messageService.GetReadReceipts(r.Context(), messageID, uid)
	if failed(w, err, missingMessage, nonMember) {
		return
	}

	JSON(w, http.StatusOK, struct {
		Count    int                          `json:"count"`
		Receipts []*models.MessageReadReceipt `json:"receipts"`
	}{len(receipts), array(receipts)})
}

func messageContent(w http.ResponseWriter, r *http.Request) (models.SendMessageInput, bool) {
	var input models.SendMessageInput
	if !decodeJSON(w, r, &input) {
		return input, false
	}
	switch {
	case input.Content == "":
		Error(w, http.StatusBadRequest, "missing_content", "content is required")
	case len(input.Content) > 4000:
		Error(w, http.StatusBadRequest, "content_too_long", "content must be 4000 characters or less")
	default:
		return input, true
	}
	return input, false
}
