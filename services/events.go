package services

import (
	"sync"
	"sync/atomic"
	"time"
)

// Event represents a transport-agnostic backend event delivered via SSE (E1) or Wails (E2).
type Event struct {
	Name       string `json:"name"`
	Payload    any    `json:"payload"`
	Generation uint64 `json:"generation"`
	Timestamp  int64  `json:"timestamp"`
}

type subscriber struct {
	ch chan Event
}

// EventBus fans out backend events to active transport subscribers without blocking publishers.
type EventBus struct {
	mu      sync.RWMutex
	nextID  atomic.Uint64
	dropped atomic.Uint64
	subs    map[uint64]subscriber
}

// NewEventBus constructs an empty EventBus.
func NewEventBus() *EventBus {
	return &EventBus{
		subs: make(map[uint64]subscriber),
	}
}

// Subscribe registers a buffered event channel and returns its id, receive-only channel, and unsubscribe function.
func (b *EventBus) Subscribe(buffer int) (uint64, <-chan Event, func()) {
	if buffer <= 0 {
		buffer = 32
	}
	id := b.nextID.Add(1)
	ch := make(chan Event, buffer)

	b.mu.Lock()
	b.subs[id] = subscriber{ch: ch}
	b.mu.Unlock()

	var once sync.Once
	unsubscribe := func() {
		once.Do(func() {
			b.mu.Lock()
			if sub, ok := b.subs[id]; ok {
				delete(b.subs, id)
				close(sub.ch)
			}
			b.mu.Unlock()
		})
	}
	return id, ch, unsubscribe
}

// Publish broadcasts evt to all current subscribers. Slow subscribers drop events rather than blocking callers.
func (b *EventBus) Publish(evt Event) {
	if evt.Timestamp == 0 {
		evt.Timestamp = time.Now().UnixMilli()
	}
	b.mu.RLock()
	defer b.mu.RUnlock()
	for _, sub := range b.subs {
		select {
		case sub.ch <- evt:
		default:
			b.dropped.Add(1)
		}
	}
}

// DroppedCount returns the total number of events dropped due to full subscriber buffers.
func (b *EventBus) DroppedCount() uint64 {
	return b.dropped.Load()
}

// SubscriberCount reports the current number of active subscribers.
func (b *EventBus) SubscriberCount() int {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return len(b.subs)
}
