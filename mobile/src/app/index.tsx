import { Redirect } from 'expo-router'
import { useSession } from '@/auth/session'

export default function Start() {
  const { me } = useSession()
  return <Redirect href={me ? '/home' : '/sign-in'} />
}
