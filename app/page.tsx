"use client";
import BrandMarks from "@/app/components/BrandMarks";
import { useEffect, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import RolePortal from "./components/RolePortal";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import welcomeImage from "@/public/carousel-welcome.png";
import attendanceImage from "@/public/carousel-attendance.png";
import inventoryImage from "@/public/carousel-inventory.png";
import adminImage from "@/public/carousel-admin.png";

type Slide = {
  image: StaticImageData;
  kicker: string;
  title: string;
  accent: string;
  description: string;
  alt: string;
};
const slides: Slide[] = [
  {
    image: welcomeImage,
    kicker: "Welcome to Computer Laboratory 3: DiNumeRo",
    title: "A smarter space for",
    accent: "learning.",
    description: "One accessible system for attendance, equipment borrowing, and laboratory records.",
    alt: "Clean and organized school computer laboratory",
  },
  {
    image: attendanceImage,
    kicker: "FAST ATTENDANCE",
    title: "Scan your ID.",
    accent: "You’re recorded.",
    description: "Record laboratory attendance in seconds using your QR code, with manual entry always available.",
    alt: "Student scanning a school ID QR code in a computer laboratory",
  },
  {
    image: inventoryImage,
    kicker: "EQUIPMENT ACCOUNTABILITY",
    title: "Every device,",
    accent: "properly tracked.",
    description: "Scan the equipment QR code to record borrowing details, availability, and expected return dates.",
    alt: "Organized laboratory devices with QR asset labels",
  },
  {
    image: adminImage,
    kicker: "ORGANIZED RECORDS",
    title: "Clear data.",
    accent: "Better decisions.",
    description: "Authorized administrators can review attendance, inventory, and borrowing activity from one dashboard.",
    alt: "Laboratory administrator reviewing a digital records dashboard",
  },
];

export default function WelcomePage() {
  const [paused, setPaused] = useState(false);
  const [awake, setAwake] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (awake || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActive(current => (current + 1) % slides.length), 6500);
    return () => window.clearInterval(timer);
  }, [awake, paused]);
  const move = (direction: number) => setActive(current => (current + direction + slides.length) % slides.length);
  const slide = slides[active];
  return (
    <main
      className="carousel-page"
      data-paused={paused || awake}
      style={{ "--slide-ms": "6500ms" } as React.CSSProperties}
      onClick={() => !awake && setAwake(true)}
    >
      <div className="carousel-images">
        {slides.map((item, index) => (
          <Image
            key={item.alt}
            src={item.image}
            alt={item.alt}
            fill
            priority={index === 0}
            sizes="100vw"
            className={index === active ? "carousel-image active" : "carousel-image"}
          />
        ))}
      </div>
      <div className="kiosk-shade" />
      <header className="kiosk-header">
        <div className="kiosk-brand">
          <BrandMarks />
          <div><b>Computer Laboratory 3: DiNumeRo</b><small>Dayap National Integrated High School</small></div>
        </div>
        <span className="system-live"><i /> System online</span>
      </header>
      <section className="kiosk-hero carousel-copy" key={active}>
        <p className="hero-eyebrow">{slide.kicker}</p>
        <h1>{slide.title}<br /><em>{slide.accent}</em></h1>
        <p>{slide.description}</p>
      </section>
      <div className="carousel-controls" onClick={event => event.stopPropagation()}>
        <button onClick={() => setPaused(!paused)} aria-label={paused ? "Play slideshow" : "Pause slideshow"}>
          {paused ? <Play /> : <Pause />}
        </button>
        <button onClick={() => move(-1)} aria-label="Previous slide"><ArrowLeft /></button>
        <div className="carousel-dots">
          {slides.map((item, index) => (
            <button
              key={item.kicker}
              className={index === active ? "active" : ""}
              onClick={() => setActive(index)}
              aria-label={`Show slide ${index + 1}: ${item.kicker.toLowerCase()}`}
            >
              <i />
            </button>
          ))}
        </div>
        <span aria-hidden="true">{String(active + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}</span>
        <button onClick={() => move(1)} aria-label="Next slide"><ArrowRight /></button>
      </div>
      <button type="button" className="tap-prompt" onClick={() => setAwake(true)} aria-haspopup="dialog">
        <span>Choose your role to continue</span>
        <i aria-hidden="true" />
      </button>
      {awake && <RolePortal onClose={() => setAwake(false)} />}
    </main>
  );
}
