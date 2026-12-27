import { describe, expect, it } from 'vitest'
import {
  cleanTranscript,
  heardSpeech,
  isStopPhrase,
  normalizeForStop
} from '../../src/main/audio/utterance'

function sine(amplitude: number, samples: number, sampleRate = 16000): Int16Array {
  const out = new Int16Array(samples)
  for (let i = 0; i < samples; i += 1) {
    out[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * amplitude)
  }
  return out
}

describe('stop, said in more than one word (TASK-85)', () => {
  it.each(['잠깐 멈춰', '잠깐만 멈춰 줘', '이제 그만', '거기서 멈춰', '아니 잠깐 멈춰', 'wait, stop', 'just stop', 'ちょっと待って、止めて', '等一下，停'])('"%s" stops', (said) => expect(isStopPhrase(said)).toBe(true))
  it.each([
    '아 멈춰', '어 그만', '야 멈춰 봐', '아니 그만해', '스톱 스톱', '멈춰 멈춰', '멈춰 제발', '그만 좀', '아 됐어 그만', '어 잠깐만 스톱.', 'oh stop', 'ok stop please', 'hey stop it', 'stop stop stop', 'no no stop', 'please just stop now',
    'あ、止めて', 'もう止めて', 'ちょっと止めて', 'えっと ちょっと止めてもらえる', '啊停', '快停下', '停停停', 'अरे रुको', 'बस रुको', 'रुको रुको'
  ])('"%s" stops, with a small word beside it (TASK-100)', (said) => expect(isStopPhrase(said)).toBe(true))
  it.each(['아 멈춰 있는 화면 다시 켜 줘', '그만 보고 싶어', '스톱워치 켜 줘', 'stop sign', "don't stop", 'non-stop music', 'please stop the music', 'oh', '야', '止まらない', '停车场在哪', 'रुको मत'])('"%s" is no such stop', (said) =>
    expect(isStopPhrase(said)).toBe(false)
  )
  it.each(['잠깐 기다렸다가 눌러줘', '타이머 멈춰', '음악 정지', '지금', '이제 메일 열어줘', 'stop the timer', 'wait for the page', 'now'])('"%s" does not', (said) => expect(isStopPhrase(said)).toBe(false))
})

describe('utterance gate', () => {
  it('rejects silence below -55 dBFS', () => {
    const silence = new Int16Array(1600)
    expect(heardSpeech(silence, 16000)).toBe(false)
    const veryQuiet = sine(20, 1600)
    expect(heardSpeech(veryQuiet, 16000)).toBe(false)
    const speech = sine(12000, 1600)
    expect(heardSpeech(speech, 16000)).toBe(true)
    expect(heardSpeech(new Int16Array(0), 16000)).toBe(false)
  })

  it('strips transcription noise tags and rejects tag-only transcripts', () => {
    expect(cleanTranscript('[BLANK_AUDIO]')).toBe('')
    expect(cleanTranscript('(silence) ♪')).toBe('')
    // Lines Whisper makes up from noise, in any case and punctuation (Opensky): never a request.
    for (const line of ['Thank you.', 'you', 'Thanks for watching!', '시청해 주셔서 감사합니다.', 'ご視聴ありがとうございました', '谢谢观看。']) {
      expect(cleanTranscript(line), line).toBe('')
    }
    // Only the whole line: a real request that says it stays.
    expect(cleanTranscript('Thank you, now send it')).toBe('Thank you, now send it')
    expect(cleanTranscript('reply thank you')).toBe('reply thank you')
    expect(cleanTranscript('♪ hello [noise] world *cough*')).toBe('hello world')
    // A hesitation alone is no request; a sound that can mean yes may answer Freedive, and stays.
    for (const line of ['음', '음...', '으음', '흠', 'Um.', 'uh', 'Hmm?', 'えーと', 'うーん', '嗯', '음 음']) {
      expect(cleanTranscript(line), line).toBe('')
    }
    for (const line of ['어', '응', '네', 'ok', '음 그거 열어줘', 'um, open Safari', '음악 틀어줘', 'Umbrella']) {
      expect(cleanTranscript(line), line).toBe(line)
    }
    expect(cleanTranscript('').replace(/\s+/g, ' ').trim()).toBe('')
  })
})

describe('stop phrases', () => {
  it('matches whole-utterance stop words across languages with polite wrappers', () => {
    for (const phrase of [
      'stop',
      'Stop!',
      'stop stop',
      'hey freedive, stop please',
      'cancel that',
      'never mind',
      '멈춰',
      '제발 그만해',
      'Wait.',
      'Hold on!',
      'No, stop.',
      'no no stop',
      '잠깐만요',
      '잠깐, 잠깐',
      '기다려 봐',
      '아니 멈춰',
      '아니, 잠깐만',
      '待って',
      '等一下',
      '不，停',
      '止めて',
      'やめてください',
      '停止',
      '停下',
      'रुको',
      'Ruko.',
      'band karo',
      'توقف',
      'стоп',
      'arrête',
      'para',
      'stopp bitte',
      'por favor para'
    ]) {
      expect(isStopPhrase(phrase), phrase).toBe(true)
    }
  })

  it('does not treat a sentence containing a stop word as a stop phrase', () => {
    for (const phrase of [
      'stop the timer',
      'no',
      '아니',
      'wait for the page to load',
      '잠깐 메모 열어 줘',
      '저장 버튼 나올 때까지 기다려',
      'hold on to that tab',
      'cancel my meeting at noon',
      "don't stop the music",
      'scroll down',
      'hello world',
      'stop 이라고 써줘',
      '[BLANK_AUDIO]'
    ]) {
      expect(isStopPhrase(phrase), phrase).toBe(false)
    }
  })

  it('normalizes accents, punctuation and case for comparison', () => {
    expect(normalizeForStop("S'il te plaît, ARRÊTE !")).toBe("s'il te plait arrete")
  })
})
