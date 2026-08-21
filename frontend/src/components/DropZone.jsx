import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { UploadCloud, Plus } from "lucide-react";

export default function DropZone({ onFiles, disabled, targetName }) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = useCallback(
    (fileList) => {
      if (!fileList || fileList.length === 0) return;
      onFiles(fileList);
    },
    [onFiles]
  );

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      setIsDragging(false);
      if (disabled) return;
      handleFiles(e.dataTransfer.files);
    },
    [disabled, handleFiles]
  );

  return (
    <>
      {/* Desktop / large drag-and-drop zone */}
      <motion.div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        onClick={() => !disabled && inputRef.current?.click()}
        animate={{
          borderColor: isDragging ? "rgba(0,245,212,0.8)" : "rgba(255,255,255,0.08)",
          scale: isDragging ? 1.01 : 1,
        }}
        className={`hidden sm:flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed
        glass p-12 cursor-pointer transition-colors
        ${disabled ? "opacity-40 cursor-not-allowed" : "hover:border-neon/50"}`}
      >
        <div className={`p-4 rounded-full bg-neon/10 ${isDragging ? "shadow-neon" : ""}`}>
          <UploadCloud className="text-neon" size={32} />
        </div>
        <p className="text-white/80 font-medium">
          {disabled ? "Select a device above to enable sending" : "Drag & drop files here"}
        </p>
        <p className="text-white/40 text-sm">
          {disabled ? "" : `or click to browse — sending to ${targetName || "…"}`}
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </motion.div>

      {/* Mobile floating action button */}
      <button
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className={`sm:hidden fixed bottom-6 right-6 z-30 w-16 h-16 rounded-full flex items-center justify-center
        bg-neon text-black shadow-neon active:scale-95 transition-transform
        ${disabled ? "opacity-40" : ""}`}
      >
        <Plus size={28} />
      </button>
    </>
  );
}
