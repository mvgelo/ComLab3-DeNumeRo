"use client";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { GraduationCap, Monitor } from "lucide-react";

// The two logos beside the system name. Put the real files in the project's `public` folder:
//   public/school-logo.png      the school logo
//   public/dinumero-logo.png    the DiNumeRo logo
// Until a file exists, the placeholder icon is shown instead, so nothing breaks.
function Mark({ className, src, title, Fallback }: { className: string; src: string; title: string; Fallback: ComponentType }) {
  const [missing, setMissing] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  // A missing file can fail before React is listening, so check once after the first render too.
  useEffect(() => {
    if (image.current?.complete && image.current.naturalWidth === 0) setMissing(true);
  }, []);
  return (
    <span className={missing ? className : `${className} has-logo`} title={title}>
      {missing
        ? <Fallback />
        // eslint-disable-next-line @next/next/no-img-element
        : <img ref={image} src={src} alt="" onError={() => setMissing(true)} />}
    </span>
  );
}

export default function BrandMarks() {
  return (
    <div className="brand-marks" aria-hidden="true">
      <Mark className="school-emblem" src="/school-logo.png" title="School logo" Fallback={GraduationCap} />
      <Mark className="system-emblem" src="/dinumero-logo.png" title="DiNumeRo" Fallback={Monitor} />
    </div>
  );
}
