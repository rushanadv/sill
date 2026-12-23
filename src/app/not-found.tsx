import Link from 'next/link'
export const metadata = { title: 'Nothing in this part of the sky | Aurora Window' }
export default function NotFound() {
  return (<main className="lost"><h1>Clouded over</h1><p>There is no page here. The sky is still going, though.</p><Link href="/">Back to the globe</Link></main>)
}
