"use client";

import React, { useEffect, useState } from "react";

export function AmbientSpotlight() {
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      setPosition({ x: e.clientX, y: e.clientY });
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  if (!position) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 transition-opacity duration-500 ease-out"
      style={{
        background: `radial-gradient(750px circle at ${position.x}px ${position.y}px, rgba(135, 91, 255, 0.075), rgba(34, 211, 238, 0.03) 40%, transparent 80%)`,
      }}
    />
  );
}