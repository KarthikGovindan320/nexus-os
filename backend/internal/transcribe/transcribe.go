package transcribe

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

type Segment struct {
	Start int64  `json:"start"`
	End   int64  `json:"end"`
	Text  string `json:"text"`
}

type SegmentWithSpeaker struct {
	Start   int64  `json:"start"`
	End     int64  `json:"end"`
	Text    string `json:"text"`
	Speaker string `json:"speaker"`
}

type MetadataEvent struct {
	Type      string `json:"type"`
	Name      string `json:"name"`
	Speaker   string `json:"speaker"`
	Text      string `json:"text"`
	Timestamp int64  `json:"timestamp"`
	StartTime int64  `json:"startTime"`
	EndTime   int64  `json:"endTime"`
}

type Service struct {
	binaryPath string
	modelPath  string
	logger     *slog.Logger
}

func NewService(binaryPath, modelPath string, logger *slog.Logger) *Service {
	return &Service{
		binaryPath: binaryPath,
		modelPath:  modelPath,
		logger:     logger,
	}
}

func (s *Service) Transcribe(ctx context.Context, audioFilePath string) ([]Segment, error) {
	outDir := filepath.Dir(audioFilePath)
	baseName := strings.TrimSuffix(filepath.Base(audioFilePath), filepath.Ext(audioFilePath))
	jsonOutPath := filepath.Join(outDir, baseName+".json")

	cmd := exec.CommandContext(ctx, s.binaryPath,
		"-m", s.modelPath,
		"-f", audioFilePath,
		"--output-json",
		"--output-file", filepath.Join(outDir, baseName),
		"--language", "auto",
		"--no-prints",
	)
	cmd.Stderr = os.Stderr

	s.logger.Info("running whisper", "binary", s.binaryPath, "model", s.modelPath, "audio", audioFilePath)

	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("whisper execution failed: %w (output: %s)", err, string(output))
	}

	jsonData, err := os.ReadFile(jsonOutPath)
	if err != nil {
		return nil, fmt.Errorf("failed to read whisper output: %w", err)
	}
	defer os.Remove(jsonOutPath)

	var whisperOutput struct {
		Transcription []struct {
			Timestamps struct {
				From string `json:"from"`
				To   string `json:"to"`
			} `json:"timestamps"`
			Offsets struct {
				From int64 `json:"from"`
				To   int64 `json:"to"`
			} `json:"offsets"`
			Text string `json:"text"`
		} `json:"transcription"`
	}

	if err := json.Unmarshal(jsonData, &whisperOutput); err != nil {
		return nil, fmt.Errorf("failed to parse whisper JSON: %w", err)
	}

	segments := make([]Segment, 0, len(whisperOutput.Transcription))
	for _, t := range whisperOutput.Transcription {
		text := strings.TrimSpace(t.Text)
		if text == "" {
			continue
		}
		segments = append(segments, Segment{
			Start: t.Offsets.From,
			End:   t.Offsets.To,
			Text:  text,
		})
	}

	return segments, nil
}

func (s *Service) AlignSpeakers(segments []Segment, metadata []MetadataEvent) []SegmentWithSpeaker {
	speakingEvents := make([]MetadataEvent, 0)
	captionEvents := make([]MetadataEvent, 0)

	for _, e := range metadata {
		switch e.Type {
		case "speaking":
			speakingEvents = append(speakingEvents, e)
		case "caption":
			captionEvents = append(captionEvents, e)
		}
	}

	sort.Slice(speakingEvents, func(i, j int) bool {
		return speakingEvents[i].StartTime < speakingEvents[j].StartTime
	})

	result := make([]SegmentWithSpeaker, 0, len(segments))
	for _, seg := range segments {
		speaker := findSpeaker(seg.Start, seg.End, speakingEvents, captionEvents)
		result = append(result, SegmentWithSpeaker{
			Start:   seg.Start,
			End:     seg.End,
			Text:    seg.Text,
			Speaker: speaker,
		})
	}

	return result
}

func findSpeaker(start, end int64, speakingEvents, captionEvents []MetadataEvent) string {
	midpoint := (start + end) / 2

	// First try caption events — they have direct speaker attribution
	for _, c := range captionEvents {
		if c.Timestamp >= start && c.Timestamp <= end && c.Speaker != "" && c.Speaker != "Unknown" {
			return c.Speaker
		}
	}

	// Then try speaking events — find who was speaking at the segment midpoint
	bestMatch := ""
	bestOverlap := int64(0)
	for _, e := range speakingEvents {
		overlapStart := max64(start, e.StartTime)
		overlapEnd := min64(end, e.EndTime)
		overlap := overlapEnd - overlapStart
		if overlap > bestOverlap {
			bestOverlap = overlap
			bestMatch = e.Name
		}
		// Also check midpoint containment
		if e.StartTime <= midpoint && midpoint <= e.EndTime && e.Name != "" {
			return e.Name
		}
	}

	if bestMatch != "" {
		return bestMatch
	}
	return "Unknown"
}

func max64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}

func min64(a, b int64) int64 {
	if a < b {
		return a
	}
	return b
}
