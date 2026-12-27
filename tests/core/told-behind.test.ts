import { describe, expect, it } from 'vitest'
import { everydayAsks } from '../../src/main/core/everyday-said'
import { withoutTold } from '../../src/main/core/told-behind'

// TASK-100: people tell why, thank, sigh and say it once more behind what they ask, in the same breath. That changes nothing about
// what is asked, but a condition, a correction, a time or a second request there does.
const asks = (said: string): string | undefined => {
  const asked = everydayAsks(said)
  return asked?.map(({ ask }) => ask).join(' + ')
}

describe('what is only told behind a request', () => {
  it.each([
    ['Korean', [
      ['소리 좀 줄여 줘 너무 시끄러워', '소리 좀 줄여 줘'], ['10초 뒤로 가 줘 방금 못 들었어', '10초 뒤로 가 줘'], ['잠깐 멈춰 봐 아 밥 좀 먹고 올게', '잠깐 멈춰 봐'], ['자막 켜 줘 애들 자거든', '자막 켜 줘'],
      ['다음 곡으로 넘겨 줘 이거 별로야', '다음 곡으로 넘겨 줘'], ['음악 잠깐 꺼봐 전화 왔어', '음악 잠깐 꺼봐'], ['글씨 좀 키워 줘 눈이 침침해서', '글씨 좀 키워 줘'], ['영상 멈춰 줘 밥 좀 먹게', '영상 멈춰 줘'],
      ['이 탭 닫아 줘 이제 필요 없어 음 그래', undefined], ['블로그 눌러주세요 이웃 새 글 좀 보게', '블로그 눌러주세요'], ['사진 폴더 열어 봐 그 그 그거 사진 폴더', '사진 폴더 열어 봐'], ['카카오톡 열어 줘 아 맞다 카톡', '카카오톡 열어 줘']
    ]],
    ['English', [
      ["turn it down it's too loud", 'turn it down'], ["go back ten seconds i missed it", 'go back ten seconds'], ["turn it up i can't hear, it's too quiet", 'turn it up'], ['pause this, someone is at the door', 'pause this'],
      ['zoom in my eyes are tired', 'zoom in'], ['turn the captions on the baby is sleeping', 'turn the captions on'], ['second one please sorry the second one', 'second one'], ['open the second one, uh, the second one', 'open the second one'], ['turn it down, sorry, down', 'turn it down'], ["close this tab i'm done with it", 'close this tab']
    ]],
    ['Japanese', [
      ['音を小さくしてうるさいから', '音を小さくして'], ['10秒戻して聞き逃しちゃった', '10秒戻して'], ['ちょっと止めて電話かかってきた', 'ちょっと止めて'], ['字幕をつけて、子供が寝てるの', '字幕をつけて'], ['次の動画にしてつまんないな', '次の動画にして']
    ]],
    ['Chinese', [
      ['把声音调小一点太吵了', '把声音调小一点'], ['后退十秒刚才没听到', '后退十秒'], ['打开字幕吓我一跳啊', '打开字幕'], ['快进十秒吧这段太长了', '快进十秒吧'], ['关闭这个标签页太吵了', '关闭这个标签页'], ['暂停一下我在打电话呢', '暂停一下']
    ]],
    ['Hindi', [
      ['आवाज़ कम करो बहुत शोर है', 'आवाज़ कम करो'], ['दस सेकंड पीछे जाओ वो सीन मिस हो गया', 'दस सेकंड पीछे जाओ'], ['नया नोट बनाओ abhi kuch yaad rakhna Hai.', 'नया नोट बनाओ']
    ]]
  ] as const)('is taken off in %s', (_, said) => {
    expect(said.map(([one]) => [one, withoutTold(one)])).toEqual(said)
  })

  it('stays where it says how much, which one, when, or something else to do', () => {
    for (const said of [
      '소리 줄여 줘 조금만', '소리 줄여 줘 아니 키워 줘', '음악 꺼 줘 이 노래 끝나면', '두 번째 거 눌러 줘 그 옆에 있는 거', '소리 줄여 줘 자막도 켜 줘', '재즈 틀어 줘 난 행복해', '노래 틀어 줘 나 우울해', '소리 줄여 줘 지금 몇 시야',
      'turn it down a little', 'turn it down no wait turn it up', 'pause it after this song', 'click the one i opened yesterday', 'go back to the page i was on', 'turn it down and turn off the lights', 'open it in safari', 'go back 10 seconds i mean 30',
      '音を小さくして、やっぱり大きくして', '音を小さくして、やっぱりいいや', '音を小さくして、別のが見たい', '曲を止めて、この曲が終わったら', '一番目を開いて英語で', '把声音调小一点不对调大一点', '把声音调小一点太吵了再把字幕打开啊', '打开字幕我听不清把声音调大一点啊', '暂停一下等这首歌放完', '打开第二个蓝色的那个', 'आवाज़ कम करो नहीं ज़्यादा करो', 'अगला वीडियो चलाओ दस मिनट बाद'
    ]) expect([said, withoutTold(said)]).toEqual([said, undefined])
  })

  it('stays with what is sent, written, looked for or chosen: there it may set what is wanted', () => {
    for (const said of ['엄마한테 늦는다고 보내 줘 지금 회의 중이야', '맛집 찾아 줘 근데 나 새우 알레르기 있어', "find me a restaurant i'm allergic to shrimp", "text mom i'm late", '搜一下餐厅我对虾过敏', '给妈妈发个消息我晚点到啊', '母にメッセージ送って、今会議中だから', 'レストラン探してエビが食べられないから', 'माँ को मैसेज भेजो मैं लेट हूँ']) {
      expect([said, withoutTold(said)]).toEqual([said, undefined])
    }
  })

  it('and the request is done once, by a rule', () => {
    expect(['소리 좀 줄여 줘 너무 시끄러워', '10초 뒤로 가 줘 방금 못 들었어', "turn it down it's too loud", 'pause this, someone is at the door', '全画面にして目が疲れちゃった', '打开字幕我听不清', 'सबटाइटल चालू करो कुछ सुनाई नहीं दे रहा'].map(asks)).toEqual([
      'volume', 'seek', 'volume', 'pause', 'fullscreen', 'captions', 'captions'
    ])
    // "Too loud" is a request by itself: with one before it, it is not a second.
    expect(everydayAsks('소리 좀 줄여 줘, 너무 시끄럽다')).toEqual([{ ask: 'volume', by: -2 }])
  })

  it('and with a verb alone: there it may be the name of what is to be played', () => {
    for (const said of ['틀어 줘 너무 슬퍼', '노래 틀어 줘 너무 심심해']) expect([said, withoutTold(said)]).toEqual([said, undefined])
  })

  it('leaves a long account whole', () => {
    for (const long of [
      '어제부터 계속 이 영상이 자꾸 끊기고 화면도 까맣게 나오고 그래서 답답한데 친구는 자기 거는 괜찮다고 하고 소리 줄여 줘 너무 시끄러워',
      "so yesterday i was watching this thing with my brother and the picture kept freezing all the time and he said his was fine and anyway turn it down it's too loud",
      '昨日からずっとこの動画が何度も止まるし画面も真っ暗になるし友達のは平気らしいんだけど、音を小さくして、うるさいから'
    ]) expect(withoutTold(long)).toBeUndefined()
    expect(withoutTold(`${'오늘 회의에서 나온 이야기를 하나하나 다 정리해서 문서로 만들고 그걸 팀 사람들한테 나눠 주고 나서 '}소리 줄여 줘 너무 시끄러워`)).toBeUndefined()
  })
})
