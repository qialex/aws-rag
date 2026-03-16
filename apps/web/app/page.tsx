import { redirect } from "next/navigation"

// Server component — redirect immediately, no flash
export default function HomePage() {
  redirect("/dashboard")
}
