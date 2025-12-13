import { useState, useEffect } from "react";

function App() {
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(false);
  const [finished, setFinished] = useState(false);
  const [score, setScore] = useState(null);

  // 📘 文法別復習
  const [reviewTag, setReviewTag] = useState(null);
  const [reviewQuestions, setReviewQuestions] = useState([]);

  const grammarLabel = (tag) => {
    const map = {
      be_verb: "be動詞(Be Verb)", 
      present_simple: "現在形(Simple Present)", 
      past_simple: "過去形(Past Tense)", 
      present_perfect: "現在完了(Present Perfect Tense)", 
      future: "未来形(Future Tense)", 
      preposition: "前置詞(Preposition)",
    };
    return map[tag] || tag;
  };

  //復習用関数
  const generateReviewTest = async (tag, wrongQuestions) => {
    setLoading(true);
    setFinished(false);
    setScore(null);

    const res = await fetch("http://127.0.0.1:8000/api/generate_review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        difficulty,
       grammar_tag: tag,
        base_examples: wrongQuestions.map(q => q.text),
      }),
    });

    const data = await res.json();

    setReviewTag(null);
    setReviewQuestions([]);

    setQuestions(data.questions);
    setAnswers({});
    setLoading(false);
  };



  // 履歴
  const [history, setHistory] = useState([]);

  // UI制御
  const [openHistoryId, setOpenHistoryId] = useState(null);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const [difficulty, setDifficulty] = useState("junior");
  const labels = ["A", "B", "C", "D"];

  // 初回ロード
  useEffect(() => {
    const saved = localStorage.getItem("grammar_history");
    if (saved) setHistory(JSON.parse(saved));
  }, []);

  //総合成績
  const getSummary = () => {
    const totalTests = history.length;

    let totalQuestions = 0;
    let totalCorrect = 0;
    const grammarCount = {};

    history.forEach((h) => {
      totalQuestions += h.total;
      totalCorrect += h.score;

      h.questions.forEach((q, idx) => {
        const userAnswer = h.answers[idx];
        if (!userAnswer) return;

        if (normalize(userAnswer) !== normalize(q.correct_answer)) {
          const tag = q.grammar_tag;
          if (!tag) return;
          grammarCount[grammarLabel(tag)] = (grammarCount[grammarLabel(tag)] || 0) + 1;
        }
      });
    });

    const accuracy = totalQuestions
      ? Math.round((totalCorrect / totalQuestions) * 100)
      : 0;

    const mostMistakenGrammar =
      Object.entries(grammarCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "なし";

    return {
      totalTests,
      totalQuestions,
      totalCorrect,
      accuracy,
      mostMistakenGrammar,
    };
  };


  // テスト生成
  const generateTest = async () => {
    setLoading(true);
    setFinished(false);
    setScore(null);

    const res = await fetch("http://127.0.0.1:8000/api/generate_test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ difficulty }),
    });

    const data = await res.json();

    setReviewTag(null);
    setReviewQuestions([]);

    setQuestions(data.questions);
    setAnswers({});
    setLoading(false);
  };

  const selectAnswer = (qIndex, choice) => {
    if (finished) return;
    setAnswers({ ...answers, [qIndex]: choice });
  };

  const normalize = (str) =>
    String(str).trim().toLowerCase().replace(/[.]/g, "");

  const isCorrect = (qIndex, choice) =>
    normalize(choice) === normalize(questions[qIndex].correct_answer);

  const getButtonColor = (qIndex, choice) => {
    if (!finished) return "#eee";
    if (isCorrect(qIndex, choice)) return "lightgreen";
    if (choice === answers[qIndex]) return "lightcoral";
    return "#eee";
  };

  // 採点
  const finishTest = () => {
    let totalCorrect = 0;
    questions.forEach((_, idx) => {
      if (answers[idx] && isCorrect(idx, answers[idx])) totalCorrect++;
    });

    const record = {
      id: new Date().toISOString(),
      date: new Date().toLocaleString(),
      difficulty,
      score: totalCorrect,
      total: questions.length,
      questions,
      answers,
    };

    const newHistory = [record, ...history];
    setHistory(newHistory);
    localStorage.setItem("grammar_history", JSON.stringify(newHistory));

    setScore(totalCorrect);
    setFinished(true);
  };

  // 再挑戦
  const retryWrongQuestions = (record) => {
    const wrong = record.questions.filter((q, idx) => {
      const a = record.answers[idx];
      if (!a) return true;
      return normalize(a) !== normalize(q.correct_answer);
    });

    if (wrong.length === 0) {
      alert("全問正解です！🎉");
      return;
    }

    setQuestions(wrong);
    setAnswers({});
    setFinished(false);
    setScore(null);
  };

  //文法別復習を開始する関数
  const startGrammarReview = (tag) => {
    const collected = [];

    history.forEach(record => {
      record.questions.forEach((q, idx) => {
        const userAnswer = record.answers[idx];
        if (!userAnswer) return;

        if (
          q.grammar_tag === tag &&
          normalize(userAnswer) !== normalize(q.correct_answer)
        ) {
          collected.push(q);
        }
      });
    });

    setReviewTag(tag);
    setReviewQuestions(collected);
  };


  // 折りたたみ
  const toggleHistory = (id) => {
    setOpenHistoryId(openHistoryId === id ? null : id);
  };

  // 文法ミス集計
  const getGrammarMistakes = () => {
    const stats = {};
    history.forEach((r) => {
      r.questions.forEach((q, i) => {
        const a = r.answers[i];
        if (!a) return;
        if (normalize(a) !== normalize(q.correct_answer)) {
          const tag = q.grammar_tag;
          if (!tag) return;
          stats[tag] = (stats[tag] || 0) + 1;
        }
      });
    });
    return Object.entries(stats).sort((a, b) => b[1] - a[1]);
  };

  const RECENT_LIMIT = 5;
  const recentHistory = history.slice(0, RECENT_LIMIT);

  return (
  <div>
    {reviewTag ? (
      <>
        <button onClick={() => setReviewTag(null)}>
          ← 戻る
        </button>

        <h2>📘 文法別復習：{grammarLabel(reviewTag)}</h2>

        {reviewQuestions.length === 0 ? (
          <p>この文法のミスはありません 🎉</p>
        ) : (
          reviewQuestions.map((q, idx) => (
            <div key={idx} style={styles.card}>
              <h3>{q.text}</h3>
              <p>✅ 正解：{q.correct_answer}</p>
              <p>💡 解説：{q.explanation}</p>
            </div>
          ))
        )}
        <button
          onClick={() => generateReviewTest(reviewTag, reviewQuestions)}
          disabled={reviewQuestions.length === 0}
          style={styles.generateBtn}
        >
          この文法で新しい問題を解く
        </button>

      </>
    ) : (
      <div style={{ padding: 20 }}>
        {!showAllHistory ? (
          <>
            {/* ===== ホーム ===== */}

          {history.length > 0 && (() => {
            const summary = getSummary();
            return (
              <div style={styles.card}>
                <h2>📈 学習サマリー</h2>
                <p>🧪 テスト回数：{summary.totalTests}</p>
                <p>✅ 正答数：{summary.totalCorrect} / {summary.totalQuestions}</p>
                <p>🎯 正答率：{summary.accuracy}%</p>
                <p>🧠 よく間違える文法：{summary.mostMistakenGrammar}</p>
              </div>
            );
          })()}


            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              <option value="elementary">小学校</option>
              <option value="junior">中学校</option>
              <option value="senior">高校</option>
            </select>

            <button onClick={generateTest} style={styles.generateBtn}>
              Generate Grammar Test
            </button>

            {/* 文法ミス */}
            {history.length > 0 && (
              <div style={styles.card}>
                <h2>📊 よく間違える文法</h2>
                {getGrammarMistakes().length > 0 && (
                  <div style={styles.card}>
                    <h2>📊 文法ミス分布（トップ5）</h2>

                    {getGrammarMistakes().slice(0, 5).map(([tag, count]) => {
                      const max = getGrammarMistakes()[0][1]; // 最大値
                      const width = Math.round((count / max) * 100);

                      return (
                        <div 
                        key={tag}
                        style={{ marginBottom: 10, cursor: "pointer" }}
                        onClick={() => startGrammarReview(tag)}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span>{grammarLabel(tag)}</span>
                            <span>{count}回</span>
                          </div>

                          <div style={styles.barBackground}>
                            <div
                              style={{
                                ...styles.barFill,
                                width: `${width}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/*{getGrammarMistakes().map(([tag, c]) => (
                  <p
                    key={tag}
                    style={{ cursor: "pointer", textDecoration: "underline" }}
                    onClick={() => startGrammarReview(tag)}
                  >
                    {tag}：{c}回
                  </p>
                ))}*/}
              </div>
            )}

            {loading && <p>Loading...</p>}

            {!loading &&
              questions.map((q, idx) => (
                <div key={idx} style={styles.card}>
                  <h3>{idx + 1}. {q.text}</h3>

                  {q.choices.map((choice, cIdx) => (
                    <button
                      key={cIdx}
                      onClick={() => selectAnswer(idx, choice)}
                      style={{
                        ...styles.choiceBtn,
                        background: getButtonColor(idx, choice),
                      }}
                    >
                      <strong>{labels[cIdx]})</strong> {choice}
                    </button>
                  ))}

                  {finished &&
                    answers[idx] &&
                    !isCorrect(idx, answers[idx]) && (
                      <div style={styles.explain}>
                        <p>✅ 正解：{q.correct_answer}</p>
                        <p>💡 {q.explanation}</p>
                      </div>
                    )}
                </div>
              ))}

            {!finished && questions.length > 0 && (
              <button onClick={finishTest} style={styles.finishBtn}>
                Finish Test
              </button>
            )}

            {finished && <h2>Score: {score}/{questions.length}</h2>}

            {/* 履歴 */}
            {recentHistory.length > 0 && (
              <div style={{ marginTop: 40 }}>
                <h2>📚 Test History</h2>

                {recentHistory.map((h) => {
                  const open = openHistoryId === h.id;
                  return (
                    <div key={h.id} style={styles.card}>
                      <div
                        onClick={() => toggleHistory(h.id)}
                        style={styles.historyHeader}
                      >
                        <strong>{h.date}</strong>
                        <span>{open ? "▲" : "▼"}</span>
                      </div>

                      {open && (
                        <>
                          <p>{h.score} / {h.total}</p>
                          <button onClick={() => retryWrongQuestions(h)}>
                            再挑戦
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}

                <button onClick={() => setShowAllHistory(true)}>
                  すべての履歴を見る
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {/* ===== 全履歴 ===== */}

            <button onClick={() => setShowAllHistory(false)}>
              ← 戻る
            </button>

            <h2>📚 全テスト履歴</h2>

            {history.map((h) => {
              const open = openHistoryId === h.id;
              return (
                <div key={h.id} style={styles.card}>
                  <div
                    onClick={() => toggleHistory(h.id)}
                    style={styles.historyHeader}
                  >
                    <strong>{h.date}</strong>
                    <span>{open ? "▲" : "▼"}</span>
                  </div>

                  {open && (
                    <>
                      <p>{h.score} / {h.total}</p>
                      <button onClick={() => retryWrongQuestions(h)}>
                        再挑戦
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    )}
  </div>
);
}


    

const styles = {
  card: {
    padding: 15,
    marginTop: 20,
    border: "1px solid #ddd",
    borderRadius: 8,
  },
  choiceBtn: {
    display: "block",
    width: "100%",
    margin: "6px 0",
    padding: 8,
  },
  generateBtn: {
    marginLeft: 10,
    padding: "8px 16px",
  },
  finishBtn: {
    marginTop: 20,
    padding: "10px 20px",
  },
  explain: {
    marginTop: 10,
    background: "#f9f9f9",
    padding: 10,
  },
  historyHeader: {
    cursor: "pointer",
    display: "flex",
    justifyContent: "space-between",
  },
  barBackground: {
    width: "100%",
    height: 10,
    background: "#eee",
    borderRadius: 5,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    background: "#4caf50",
  },
};

export default App;
