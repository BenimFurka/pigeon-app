import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
    redirect(303, `/?u=${encodeURIComponent(params.username)}`);
};
