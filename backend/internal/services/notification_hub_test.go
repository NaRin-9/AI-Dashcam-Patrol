package services

import (
	"fmt"
	"sync"
	"testing"
	"time"
)

func receive(t *testing.T, ch <-chan NotificationEvent) NotificationEvent {
	t.Helper()
	select {
	case ev, ok := <-ch:
		if !ok {
			t.Fatal("channel closed unexpectedly")
		}
		return ev
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for event")
	}
	return NotificationEvent{}
}

func assertNoEvent(t *testing.T, ch <-chan NotificationEvent) {
	t.Helper()
	select {
	case ev, ok := <-ch:
		if ok {
			t.Fatalf("unexpected event: %+v", ev)
		}
	case <-time.After(50 * time.Millisecond):
	}
}

func TestNotificationHub_PublishDeliversToSubscriber(t *testing.T) {
	hub := NewNotificationHub()
	ch, unsubscribe := hub.Subscribe("u1")
	defer unsubscribe()

	want := NotificationEvent{ID: "n1", Type: "risk_case", Data: map[string]string{"code": "C-1"}}
	hub.Publish("u1", want)

	got := receive(t, ch)
	if got.ID != want.ID || got.Type != want.Type {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestNotificationHub_IsolatesUsers(t *testing.T) {
	hub := NewNotificationHub()
	ch1, unsub1 := hub.Subscribe("u1")
	defer unsub1()
	ch2, unsub2 := hub.Subscribe("u2")
	defer unsub2()

	hub.Publish("u1", NotificationEvent{ID: "for-u1"})

	if got := receive(t, ch1); got.ID != "for-u1" {
		t.Fatalf("u1 got %+v", got)
	}
	assertNoEvent(t, ch2)
}

func TestNotificationHub_FanOutToAllConnectionsOfUser(t *testing.T) {
	hub := NewNotificationHub()
	tab1, unsub1 := hub.Subscribe("u1")
	defer unsub1()
	tab2, unsub2 := hub.Subscribe("u1")
	defer unsub2()

	hub.Publish("u1", NotificationEvent{ID: "e"})

	if receive(t, tab1).ID != "e" || receive(t, tab2).ID != "e" {
		t.Fatal("every connection of the user should receive the event")
	}
}

func TestNotificationHub_PublishWithoutSubscribers(t *testing.T) {
	hub := NewNotificationHub()
	hub.Publish("nobody", NotificationEvent{ID: "x"}) // must not panic or block
}

func TestNotificationHub_UnsubscribeClosesAndCleansUp(t *testing.T) {
	hub := NewNotificationHub()
	ch, unsubscribe := hub.Subscribe("u1")
	unsubscribe()

	select {
	case _, ok := <-ch:
		if ok {
			t.Fatal("expected closed channel")
		}
	case <-time.After(time.Second):
		t.Fatal("channel was not closed")
	}

	hub.mu.RLock()
	_, exists := hub.clients["u1"]
	hub.mu.RUnlock()
	if exists {
		t.Fatal("user entry should be removed after last unsubscribe")
	}

	// Publishing after unsubscribe must not panic (send on closed channel).
	hub.Publish("u1", NotificationEvent{ID: "late"})
}

func TestNotificationHub_UnsubscribeKeepsOtherConnections(t *testing.T) {
	hub := NewNotificationHub()
	_, unsub1 := hub.Subscribe("u1")
	ch2, unsub2 := hub.Subscribe("u1")
	defer unsub2()

	unsub1()
	hub.Publish("u1", NotificationEvent{ID: "still-here"})
	if got := receive(t, ch2); got.ID != "still-here" {
		t.Fatalf("got %+v", got)
	}
}

func TestNotificationHub_SlowConsumerDoesNotBlock(t *testing.T) {
	hub := NewNotificationHub()
	ch, unsubscribe := hub.Subscribe("u1")
	defer unsubscribe()

	done := make(chan struct{})
	go func() {
		for i := 0; i < 100; i++ { // far more than the buffer size
			hub.Publish("u1", NotificationEvent{ID: fmt.Sprint(i)})
		}
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("Publish blocked on a slow consumer")
	}

	// Buffered events are kept in order; overflow is dropped.
	if got := receive(t, ch); got.ID != "0" {
		t.Fatalf("expected first event 0, got %s", got.ID)
	}
	if n := len(ch); n != cap(ch)-1 {
		t.Fatalf("expected %d remaining buffered events, got %d", cap(ch)-1, n)
	}
}

func TestNotificationHub_Concurrent(t *testing.T) {
	hub := NewNotificationHub()
	var wg sync.WaitGroup

	for i := 0; i < 20; i++ {
		wg.Add(2)
		userID := fmt.Sprintf("u%d", i%4)
		go func() {
			defer wg.Done()
			ch, unsubscribe := hub.Subscribe(userID)
			for j := 0; j < 10; j++ {
				select {
				case <-ch:
				default:
				}
			}
			unsubscribe()
		}()
		go func() {
			defer wg.Done()
			for j := 0; j < 50; j++ {
				hub.Publish(userID, NotificationEvent{ID: "x"})
			}
		}()
	}
	wg.Wait()

	hub.mu.RLock()
	defer hub.mu.RUnlock()
	if len(hub.clients) != 0 {
		t.Fatalf("expected no clients left, got %d", len(hub.clients))
	}
}
