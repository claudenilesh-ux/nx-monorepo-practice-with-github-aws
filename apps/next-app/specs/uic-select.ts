import { act, fireEvent } from '@testing-library/react';

/** UI-25: uic-select is not registered in these specs (no Lit); read its value and choose an option the way it reports one. */
export const uicSelect = (label: string, root: ParentNode = document) => root.querySelector(`uic-select[label="${label}"]`) as HTMLElement;
export const valueOf = (select: HTMLElement) => select.getAttribute('value');
export const choose = (select: HTMLElement, value: string) => act(async () => { fireEvent(select, new CustomEvent('uic-change', { detail: { value }, bubbles: true })); });
