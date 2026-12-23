import { send } from '@/lib/live/cache'
import { spaceNow } from '@/lib/live/space'
export const dynamic = 'force-dynamic'
export const GET = async () => send(await spaceNow(), 240)
