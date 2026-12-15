package controllers

import (
	"encoding/binary"
	"testing"
)

func box(size uint32, typ string) []byte {
	h := make([]byte, 8)
	binary.BigEndian.PutUint32(h[:4], size)
	copy(h[4:], typ)
	return h
}

func TestHasVideoContainerHeader(t *testing.T) {
	cases := []struct {
		name   string
		header []byte
		want   bool
	}{
		{"mp4 ftyp", box(32, "ftyp"), true},
		{"mov moov", box(1024, "moov"), true},
		{"mov mdat", box(1024, "mdat"), true},
		{"mov wide", box(8, "wide"), true},
		{"free box", box(8, "free"), true},
		{"skip box", box(16, "skip"), true},
		{"size 0 (box extends to EOF)", box(0, "mdat"), true},
		{"size 1 (64-bit largesize)", box(1, "mdat"), true},
		{"invalid size 2", box(2, "ftyp"), false},
		{"invalid size 7", box(7, "ftyp"), false},
		{"unknown box type", box(32, "abcd"), false},
		{"uppercase type", box(32, "FTYP"), false},
		{"jpeg", []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F'}, false},
		{"png", []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'}, false},
		{"avi (RIFF)", []byte("RIFF\x00\x00\x00\x00"), false},
		{"mkv (EBML)", []byte{0x1A, 0x45, 0xDF, 0xA3, 0x01, 0x00, 0x00, 0x00}, false},
		{"plain text", []byte("not a v"), false},
		{"all zeros", make([]byte, 8), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if len(tc.header) < 8 {
				tc.header = append(tc.header, make([]byte, 8-len(tc.header))...)
			}
			if got := hasVideoContainerHeader(tc.header); got != tc.want {
				t.Fatalf("got %v, want %v for % x", got, tc.want, tc.header)
			}
		})
	}
}
