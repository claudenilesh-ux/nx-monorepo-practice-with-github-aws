/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import PersonalHome, { type HomeProject } from '../src/app/ui-v2/personal-home';

const projects = (n: number): HomeProject[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Project ${i}`, role: 'OWNER', updatedAt: '2026-12-01T00:00:00.000Z' }));
const home = (n: number, onOpen = jest.fn()) => { render(<PersonalHome userId="u1" projects={projects(n)} status="loaded" asking={false} onOpen={onOpen} onAsk={jest.fn()} onCreate={jest.fn()} onRetry={jest.fn()} />); return onOpen; };
const rows = () => document.querySelectorAll('.ph-row').length;
it('150 projects: Home shows the recent ones, View all pages in the rest, search finds any of them', () => {
  const onOpen = home(150), press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  expect(rows()).toBe(6);
  fireEvent.click(screen.getByRole('button', { name: 'View all 150' }));
  expect(rows()).toBe(10); expect(screen.getByText('Page 1 of 15')).toBeTruthy();
  press('Previous'); expect(screen.getByText('Page 1 of 15')).toBeTruthy();
  press('Next'); expect(rows()).toBe(10); expect(screen.getByText('Project 10')).toBeTruthy(); expect(screen.queryByText('Project 9')).toBeNull();
  for (let i = 0; i < 20; i++) press('Next');
  expect(screen.getByText('Page 15 of 15')).toBeTruthy(); expect(screen.getByText('Project 149')).toBeTruthy();
  const search = screen.getByRole('searchbox', { name: 'Search projects' });
  fireEvent.change(search, { target: { value: 'project 149' } });
  expect(rows()).toBe(1); expect(screen.queryByText(/^Page/)).toBeNull(); // found from the last page, in one page
  fireEvent.click(screen.getByText('Project 149')); expect(onOpen).toHaveBeenCalledWith('p149');
  fireEvent.change(search, { target: { value: 'zebra' } });
  expect(rows()).toBe(0); expect(screen.getByText(/zebra/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Show recent' })); expect(rows()).toBe(6);
});

it('a short list shows whole, with no View all', () => { home(8); expect(rows()).toBe(8); expect(screen.queryByText(/View all/)).toBeNull(); });
