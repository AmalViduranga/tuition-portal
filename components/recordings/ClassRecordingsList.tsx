"use client";

import { useState } from "react";
import { StudentRecordingRow, RecordingWatchModal } from "@/components/recordings";

interface ClassRecordingsListProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  recordings: any[];
  highlight?: string;
}

export default function ClassRecordingsList({ recordings, highlight }: ClassRecordingsListProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [selectedRecording, setSelectedRecording] = useState<any | null>(null);

  if (recordings.length === 0) {
    return (
      <div className="py-8 text-center text-slate-500 dark:text-slate-400">
        <p className="text-sm">No recordings available for this class yet.</p>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-3">
      {recordings.map((recording) => (
        <StudentRecordingRow
          key={recording.id}
          recording={recording}
          isHighlighted={highlight === recording.id}
          onOpen={() => setSelectedRecording(recording)}
        />
      ))}

      {selectedRecording && (
        <RecordingWatchModal
          recording={selectedRecording}
          onClose={() => setSelectedRecording(null)}
        />
      )}
    </div>
  );
}
