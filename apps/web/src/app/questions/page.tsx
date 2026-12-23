import { redirect } from 'next/navigation';

export default function LegacyQuestionsRedirect() {
  redirect('/sg/questions');
}
