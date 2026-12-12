'use client';
import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Modal } from 'antd';
import {
  ArrowLeftOutlined,
  CloseOutlined,
  DeleteOutlined,
  MessageOutlined,
  RobotOutlined,
  SendOutlined,
} from '@ant-design/icons';
import { api, ApiError } from '@/lib/api';
import { getAccessToken, getInMemoryAccessToken, getStoredUser } from '@/lib/auth';

type ChatMessage = { role: 'user' | 'assistant'; content: string };
type ChatResponse = { answer: string; mode: 'ai' | 'local'; suggestions?: string[] };
type Audience = 'guest' | 'STUDENT' | 'EMPLOYER' | 'ADMIN';
type Status = 'ok' | 'fallback' | 'error';
const GUEST_KEY = 'edushift.guest.chat';

/** What the panel says to each kind of user; the server keeps the answers in the same scope. */
const COPY: Record<
  Audience,
  { title: string; welcome: string; placeholder: string; footnote: string; suggestions: string[] }
> = {
  guest: {
    title: 'Tư vấn EduShift',
    welcome:
      'Chào bạn! Mình có thể giới thiệu EduShift, chỉ cách đăng ký hoặc xem giúp bạn có ca nào đang tuyển.',
    placeholder: 'Bạn muốn tìm việc gì?',
    footnote: 'Trợ lý chỉ trả lời về EduShift.',
    suggestions: [
      'EduShift là gì?',
      'Có ca nào cuối tuần này không?',
      'Đăng ký tài khoản thế nào?',
      'Doanh nghiệp đăng ca có mất phí không?',
    ],
  },
  STUDENT: {
    title: 'Trợ lý EduShift',
    welcome:
      'Chào bạn! Mình xem được lịch học và ca của bạn để gợi ý ca hợp lịch, hoặc giải đáp cách dùng EduShift.',
    placeholder: 'Hỏi về ca, lịch học…',
    footnote: 'Hãy kiểm tra thông tin ca trước khi ứng tuyển.',
    suggestions: [
      'Có ca nào hợp lịch tuần này?',
      'Mức phù hợp tính thế nào?',
      'Đồng bộ lịch trường có an toàn không?',
      'Xin nghỉ một ca thế nào?',
    ],
  },
  EMPLOYER: {
    title: 'Trợ lý tuyển dụng',
    welcome: 'Chào bạn! Mình giúp được về đăng ca, chọn ứng viên, lượt đăng và gói.',
    placeholder: 'Hỏi về đăng ca, ứng viên…',
    footnote: 'Số lượt và đơn lấy từ tài khoản của bạn.',
    suggestions: [
      'Mình còn mấy lượt đăng ca?',
      'Đăng ca nhiều ngày thế nào?',
      'Mời nhiều ứng viên cùng lúc?',
      'Khi nào nên đóng tuyển?',
    ],
  },
  ADMIN: {
    title: 'Trợ lý quản trị',
    welcome: 'Chào bạn! Mình giúp được về duyệt doanh nghiệp, doanh nghiệp mô phỏng và cấu hình hệ thống.',
    placeholder: 'Hỏi về duyệt, cấu hình…',
    footnote: 'Trợ lý chỉ đọc số liệu, không tự thay đổi gì.',
    suggestions: [
      'Có doanh nghiệp nào chờ duyệt?',
      'Duyệt doanh nghiệp thế nào?',
      'Tạo doanh nghiệp mô phỏng ra sao?',
      'Biểu đồ có tính dữ liệu demo không?',
    ],
  },
};

const STATUS_TEXT: Record<Status, string> = {
  ok: 'Sẵn sàng hỗ trợ bạn',
  fallback: 'Đang dùng câu trả lời soạn sẵn',
  error: 'Đang gặp sự cố kết nối',
};

const LINK = /\[([^\]\n]{1,80})\]\((\/[^)\s]*)\)/g;

/** Text with [label](/path) links; only paths inside the app become links, nothing is parsed as HTML. */
function Inline({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, label, href] = match;
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(
      href.startsWith('//') ? (
        label
      ) : (
        <Link key={match.index} href={href} onClick={onNavigate}>
          {label}
        </Link>
      ),
    );
    last = match.index + whole.length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

/** Paragraphs, numbered steps and bullet points, as the assistant writes them. */
function Answer({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  const blocks: { kind: 'p' | 'ol' | 'ul'; lines: string[] }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const kind = /^\d+[.)]\s/.test(line) ? 'ol' : /^[-•*]\s/.test(line) ? 'ul' : 'p';
    const content = kind === 'p' ? line : line.replace(/^(\d+[.)]|[-•*])\s+/, '');
    const previous = blocks[blocks.length - 1];
    if (kind !== 'p' && previous?.kind === kind) previous.lines.push(content);
    else blocks.push({ kind, lines: [content] });
  }
  return (
    <div className="chat-answer">
      {blocks.map((block, index) => {
        if (block.kind === 'p')
          return (
            <p key={index}>
              <Inline text={block.lines[0]} onNavigate={onNavigate} />
            </p>
          );
        const List = block.kind;
        return (
          <List key={index}>
            {block.lines.map((line, item) => (
              <li key={item}>
                <Inline text={line} onNavigate={onNavigate} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

function guestHistory(): ChatMessage[] {
  try {
    const saved = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]');
    return Array.isArray(saved)
      ? saved
          .filter(
            (item) => (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string',
          )
          .slice(-100)
      : [];
  } catch {
    return [];
  }
}

export default function ChatWidget({ support = false }: { support?: boolean }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [audience, setAudience] = useState<Audience>(support ? 'STUDENT' : 'guest');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState<Status>('ok');
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const accountRef = useRef<string | null>(null);
  const authenticated = audience !== 'guest';
  const copy = COPY[audience];

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const stored = getStoredUser();
      const shouldCheckAuth = Boolean(getInMemoryAccessToken() || stored);
      const token = shouldCheckAuth ? await getAccessToken() : null;
      if (!active) return;
      const accountKey = token ? stored?.user_id || stored?.email || 'auth' : '';
      if (accountRef.current === accountKey) return;
      accountRef.current = accountKey;
      const role = stored?.role;
      setAudience(token ? (role === 'EMPLOYER' || role === 'ADMIN' ? role : 'STUDENT') : 'guest');
      setNotice('');
      setSuggestions(null);
      if (!token) {
        setMessages(guestHistory());
        return;
      }
      setMessages([]);
      try {
        const history = await api<ChatMessage[]>('/api/chat/history?rich=true');
        if (active && accountRef.current === accountKey) setMessages(history);
      } catch {
        if (active && accountRef.current === accountKey)
          setNotice('Chưa tải được lịch sử chat. Bạn có thể thử mở lại.');
      }
    };
    window.addEventListener('edushift-account-updated', refresh);
    window.addEventListener('storage', refresh);
    void refresh();
    return () => {
      active = false;
      window.removeEventListener('edushift-account-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages, loading, open]);
  // On a phone the panel fills the screen: keep the page behind it from scrolling.
  useEffect(() => {
    if (!open || !window.matchMedia('(max-width: 600px)').matches) return;
    document.body.classList.add('chat-open');
    return () => document.body.classList.remove('chat-open');
  }, [open]);

  const save = (next: ChatMessage[]) => {
    setMessages(next);
    if (!authenticated) localStorage.setItem(GUEST_KEY, JSON.stringify(next.slice(-100)));
  };
  const send = async (text: string) => {
    const message = text.trim();
    if (!message || loading) return;
    const next: ChatMessage[] = [...messages, { role: 'user', content: message }];
    save(next);
    setInput('');
    setLoading(true);
    setNotice('');
    try {
      const result = await api<ChatResponse>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message, history: next.slice(-7, -1), rich: true }),
      });
      save([...next, { role: 'assistant', content: result.answer }]);
      setSuggestions(result.suggestions ?? []);
      setStatus(result.mode === 'local' ? 'fallback' : 'ok');
    } catch (error) {
      const limited = error instanceof ApiError && error.status === 429;
      setNotice(
        limited
          ? error.message || 'Bạn gửi hơi nhanh, thử lại sau ít phút nhé.'
          : 'Mình chưa kết nối được máy chủ. Bạn thử gửi lại sau ít phút nhé.',
      );
      if (!limited) setStatus('error');
      save(messages);
      setInput(message);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };
  const clear = () => {
    if (loading) return;
    Modal.confirm({
      title: 'Xoá cuộc trò chuyện?',
      content: 'Toàn bộ tin nhắn với trợ lý sẽ bị xoá.',
      okText: 'Xoá',
      okButtonProps: { danger: true },
      cancelText: 'Huỷ',
      onOk: async () => {
        try {
          if (authenticated) await api('/api/chat/history', { method: 'DELETE' });
          else localStorage.removeItem(GUEST_KEY);
          setMessages([]);
          setSuggestions(null);
          setNotice('');
        } catch {
          setNotice('Chưa xoá được cuộc trò chuyện. Bạn thử lại nhé.');
        }
      },
    });
  };
  const close = () => setOpen(false);
  const chips = loading ? [] : (suggestions ?? (messages.length ? [] : copy.suggestions));

  return (
    <div className={'chat-widget' + (open ? ' is-open' : '')}>
      {!open && (
        <button
          className="chat-launcher"
          type="button"
          aria-label="Mở trợ lý EduShift"
          onClick={() => setOpen(true)}
        >
          <MessageOutlined />
          <span className="chat-launcher-label">Trợ lý EduShift</span>
        </button>
      )}
      {open && (
        <section className="chat-panel" aria-label="Trợ lý EduShift">
          <header className="chat-panel-head">
            <div className="chat-panel-identity">
              {/* On a phone the close button sits on the left, away from the account menu behind it. */}
              <button className="chat-back" type="button" aria-label="Đóng trợ lý" onClick={close}>
                <ArrowLeftOutlined />
              </button>
              <span className="chat-avatar">
                <RobotOutlined />
              </span>
              <span>
                <b>{copy.title}</b>
                <small className={'chat-status is-' + status}>
                  <i /> {STATUS_TEXT[status]}
                </small>
              </span>
            </div>
            <div className="chat-head-actions">
              <button
                type="button"
                aria-label="Xoá cuộc trò chuyện"
                title="Xoá cuộc trò chuyện"
                onClick={clear}
                disabled={!messages.length || loading}
              >
                <DeleteOutlined />
              </button>
              <button className="chat-close" type="button" aria-label="Đóng trợ lý" onClick={close}>
                <CloseOutlined />
              </button>
            </div>
          </header>
          <div className="chat-messages" role="log" aria-live="polite" aria-relevant="additions text">
            {!messages.length && (
              <div className="chat-message assistant">
                <span className="chat-message-avatar">
                  <RobotOutlined />
                </span>
                <div className="chat-bubble">
                  <p>{copy.welcome}</p>
                </div>
              </div>
            )}
            {messages.map((item, index) => (
              <div className={'chat-message ' + item.role} key={index}>
                {item.role === 'assistant' && (
                  <span className="chat-message-avatar">
                    <RobotOutlined />
                  </span>
                )}
                <div className="chat-bubble">
                  {item.role === 'assistant' ? (
                    <Answer text={item.content} onNavigate={close} />
                  ) : (
                    <p>{item.content}</p>
                  )}
                </div>
              </div>
            ))}
            {notice && (
              <p className="chat-error" role="alert">
                {notice}
              </p>
            )}
            {loading && (
              <div
                className="chat-message assistant chat-pending"
                role="status"
                aria-label="Trợ lý đang trả lời"
              >
                <span className="chat-message-avatar">
                  <RobotOutlined />
                </span>
                <div className="chat-bubble">
                  <p>
                    <span className="chat-typing">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="chat-pending-label">Đang soạn câu trả lời...</span>
                  </p>
                </div>
              </div>
            )}
            {chips.length > 0 && (
              <div className="chat-suggestions" aria-label="Câu hỏi gợi ý">
                {chips.map((chip) => (
                  <button key={chip} type="button" onClick={() => void send(chip)}>
                    {chip}
                  </button>
                ))}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
          <form className="chat-compose" onSubmit={submit}>
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={copy.placeholder}
              maxLength={1000}
              aria-label="Nội dung tin nhắn"
            />
            <button type="submit" aria-label="Gửi tin nhắn" disabled={loading || !input.trim()}>
              <SendOutlined />
            </button>
          </form>
          <p className="chat-footnote">{copy.footnote}</p>
        </section>
      )}
    </div>
  );
}
