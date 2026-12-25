// Who you follow, from the Library: the same page as on your profile.
import { Redirect } from 'expo-router';
import { useAccount } from '../lib/account';

export default function Following() {
  const { listener } = useAccount();
  return <Redirect href={listener ? { pathname: '/people-list', params: { id: String(listener.id), kind: 'following' } } : '/account'} />;
}
