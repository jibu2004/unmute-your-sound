import { useEffect, useState } from "react";
/** True when the OS asks for reduced motion or the in-app switch is on. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setReduced(mq.matches || localStorage.getItem("unmute-reduce-motion") === "1");
    read();
    mq.addEventListener("change", read);
    window.addEventListener("unmute-motion", read);
    return () => { mq.removeEventListener("change", read); window.removeEventListener("unmute-motion", read); };
  }, []);
  return reduced;
}
export function setReducedMotionPreference(on: boolean) {
  localStorage.setItem("unmute-reduce-motion", on ? "1" : "0");
  document.documentElement.classList.toggle("reduce-motion", on);
  window.dispatchEvent(new Event("unmute-motion"));
}
