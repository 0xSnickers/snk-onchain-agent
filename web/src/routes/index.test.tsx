import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { i18n } from '@/i18n';
import { AppRoutes } from './index';

afterEach(cleanup);

it.each(['/kols', '/connections'])('shows not found for removed page %s', async (path) => {
  await i18n.changeLanguage('zh-CN');
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { name: '页面不存在' })).toBeInTheDocument();
});
