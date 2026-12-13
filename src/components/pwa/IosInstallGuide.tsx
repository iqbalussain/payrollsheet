import { useEffect, useState } from "react";
import { Share } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface Props {
  className?: string;
  onClick?: () => void;
}

export function IosInstallGuide({ className, onClick }: Props) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    const userAgent = navigator.userAgent;
    const isIos =
      /iPad|iPhone|iPod/.test(userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    setAvailable(isIos && !isStandalone);
  }, []);

  if (!available) return null;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={className} onClick={onClick}>
          <Share size={18} />
          <span>Add to Home Screen</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl sm:rounded-xl">
        <DialogHeader>
          <DialogTitle>Add Nexuspay to your Home Screen</DialogTitle>
          <DialogDescription>
            Safari installs this app from its Share menu rather than downloading it from the App
            Store.
          </DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-3 pl-5 text-sm leading-6 text-foreground">
          <li>
            In Safari, tap the <strong>Share</strong> button
            <Share className="mx-1 inline-block align-text-bottom" size={16} aria-label="Share" />.
          </li>
          <li>
            Scroll the share sheet and choose <strong>Add to Home Screen</strong>.
          </li>
          <li>
            If shown, turn on <strong>Open as Web App</strong>, then tap <strong>Add</strong>.
          </li>
        </ol>
        <p className="text-xs leading-5 text-muted-foreground">
          The Nexuspay icon will then open in a compact, app-like window from your Home Screen.
        </p>
      </DialogContent>
    </Dialog>
  );
}
