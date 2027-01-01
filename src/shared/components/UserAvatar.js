"use client";

import { useState } from "react";
import Image from "next/image";
import PropTypes from "prop-types";

function initials(name, email) {
  const source = String(name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export default function UserAvatar({
  name = "",
  email = "",
  src = "",
  size = 32,
  className = "",
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 font-semibold text-primary ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.34)) }}
    >
      {showImage ? (
        <Image
          src={src}
          alt=""
          width={size}
          height={size}
          unoptimized
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        initials(name, email)
      )}
    </span>
  );
}

UserAvatar.propTypes = {
  name: PropTypes.string,
  email: PropTypes.string,
  src: PropTypes.string,
  size: PropTypes.number,
  className: PropTypes.string,
};
