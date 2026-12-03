import { redirect } from 'next/navigation'

// "/" goes to Listings (v2 PRD 06a).
export default function Home() {
  redirect('/listings')
}
