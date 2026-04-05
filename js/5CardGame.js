/* =============================================================================
   5 Card Stud – Game Engine v2.0
   Fixes from v1:
     • Proper deck shuffle prevents duplicate cards
     • testFlush: frequency-count instead of broken adjacency check
     • Full hand-rank evaluation (added Straight, corrected Full House, etc.)
     • highest3 out-of-bounds array access fixed
     • Winning comparison uses full 5-card hand scores, not just private cards
   New features:
     • Three difficulty levels (Easy / Medium / Hard)
     • Real betting (ante, check, bet, call, raise, fold)
     • AI betting decisions keyed to difficulty
     • Auth integration (save results when logged in)
   ============================================================================= */

$(document).ready(function () {

    // ── Constants ───────────────────────────────────────────────────────────
    const SUIT_NAMES = ['', 'S', 'H', 'D', 'C'];
    const CARD_FACES = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

    const DIFFICULTY = {
        easy:   { ante: 10,  unit: 10,  label: 'Easy',   foldRank: 1, callRank: 1, raiseRank: 5, bluff: 0.05 },
        medium: { ante: 25,  unit: 25,  label: 'Medium',  foldRank: 0, callRank: 1, raiseRank: 3, bluff: 0.12 },
        hard:   { ante: 50,  unit: 50,  label: 'Hard',   foldRank: -1, callRank: 0, raiseRank: 2, bluff: 0.22 }
    };

    // ── Game state ──────────────────────────────────────────────────────────
    let deck = [];
    let hands = {
        user:  { num: [], suit: [], folded: false },
        comp1: { num: [], suit: [], folded: false },
        comp2: { num: [], suit: [], folded: false },
        comp3: { num: [], suit: [], folded: false }
    };
    let community = { num: [], suit: [] };
    let communityRevealed = 0;

    let difficulty     = 'medium';
    let pot            = 0;
    let currentBet     = 0;             // highest bet this sub-round
    let contributions  = {};            // how much each player put in this sub-round
    let totalWagered   = 0;             // total the player has bet this hand (for result)
    let playerBalance  = 1000;
    let bettingRound   = 0;             // 0, 1, 2  (before card 1, 2, 3)
    let gameOver       = false;
    let loggedIn       = false;
    let loggedInUser   = '';
    let handStartBalance = 0;

    const PLAYERS = ['user', 'comp1', 'comp2', 'comp3'];

    // ── Auth check ──────────────────────────────────────────────────────────
    $.get('/api/auth/status', function (data) {
        if (data.loggedIn) {
            loggedIn      = true;
            loggedInUser  = data.username;
            playerBalance = data.balance;
            $('#hudUser').text(data.username);
            $('#navAuthLink').text('Logout').on('click', function (e) {
                e.preventDefault();
                $.post('/api/auth/logout', function () { location.reload(); });
            });
        } else {
            $('#hudUser').text('Guest');
        }
        updateHUD();
    });

    // ── Difficulty selection ────────────────────────────────────────────────
    $('.diffBtn').on('click', function () {
        difficulty = $(this).attr('id').replace('Btn', '');   // easyBtn → easy
        startGame();
    });

    // ════════════════════════════════════════════════════════════════════════
    //  DECK UTILITIES
    // ════════════════════════════════════════════════════════════════════════

    function buildShuffledDeck() {
        deck = [];
        for (let s = 1; s <= 4; s++)
            for (let v = 2; v <= 14; v++)
                deck.push({ val: v, suit: s });
        // Fisher-Yates shuffle
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
    }

    function deal() { return deck.pop(); }

    function cardImg(val, suit) {
        return `<img class="cBack" src="../Cards/${CARD_FACES[val]}${SUIT_NAMES[suit]}.jpg">`;
    }

    // ════════════════════════════════════════════════════════════════════════
    //  HAND EVALUATION  (correct, complete, handles all 9 ranks)
    // ════════════════════════════════════════════════════════════════════════

    /**
     * Evaluate a 5-card hand.
     * @param {number[]} numArr  – card values 2-14
     * @param {number[]} suitArr – suits 1-4
     * @returns {{ rank:number, tiebreakers:number[], name:string }}
     *   rank 8=Straight Flush … 0=High Card
     */
    function evaluateHand(numArr, suitArr) {
        const sorted = [...numArr].sort((a, b) => b - a);   // descending

        // Flush: all suits the same (frequency-based, order-independent)
        const suitCounts = {};
        for (const s of suitArr) suitCounts[s] = (suitCounts[s] || 0) + 1;
        const isFlush = Object.values(suitCounts).some(c => c === 5);

        // Straight (including Ace-low A-2-3-4-5)
        const isStraight = checkStraight(sorted);

        // Frequency table: value → count
        const freq = {};
        for (const n of sorted) freq[n] = (freq[n] || 0) + 1;

        // Sort by count DESC then value DESC for easy tiebreaker building
        const byCount = Object.entries(freq)
            .sort((a, b) => b[1] - a[1] || parseInt(b[0]) - parseInt(a[0]))
            .map(e => parseInt(e[0]));
        const counts = byCount.map(v => freq[v]);

        if (isFlush && isStraight) return { rank: 8, tiebreakers: [aceLowTop(sorted)],  name: 'Straight Flush' };
        if (counts[0] === 4)       return { rank: 7, tiebreakers: byCount,               name: 'Four of a Kind'  };
        if (counts[0] === 3 && counts[1] === 2)
                                   return { rank: 6, tiebreakers: byCount,               name: 'Full House'      };
        if (isFlush)               return { rank: 5, tiebreakers: sorted,                name: 'Flush'           };
        if (isStraight)            return { rank: 4, tiebreakers: [aceLowTop(sorted)],   name: 'Straight'        };
        if (counts[0] === 3)       return { rank: 3, tiebreakers: byCount,               name: 'Three of a Kind' };
        if (counts[0] === 2 && counts[1] === 2)
                                   return { rank: 2, tiebreakers: byCount,               name: 'Two Pair'        };
        if (counts[0] === 2)       return { rank: 1, tiebreakers: byCount,               name: 'One Pair'        };
        return                            { rank: 0, tiebreakers: sorted,                name: 'High Card'       };
    }

    /** True if sorted-descending 5-card array forms a straight. */
    function checkStraight(desc) {
        // Ace-low: A-2-3-4-5
        if (desc[0] === 14 && desc[1] === 5 && desc[2] === 4 && desc[3] === 3 && desc[4] === 2)
            return true;
        for (let i = 0; i < 4; i++)
            if (desc[i] - desc[i + 1] !== 1) return false;
        return true;
    }

    /** For ace-low straights, the "top" card is 5, not 14. */
    function aceLowTop(desc) {
        if (desc[0] === 14 && desc[1] === 5) return 5;
        return desc[0];
    }

    /**
     * Compare two evaluated hands.
     * Returns 1 if h1 wins, -1 if h2 wins, 0 if tie.
     */
    function compareHands(h1, h2) {
        if (h1.rank !== h2.rank) return h1.rank > h2.rank ? 1 : -1;
        const len = Math.max(h1.tiebreakers.length, h2.tiebreakers.length);
        for (let i = 0; i < len; i++) {
            const t1 = h1.tiebreakers[i] || 0;
            const t2 = h2.tiebreakers[i] || 0;
            if (t1 !== t2) return t1 > t2 ? 1 : -1;
        }
        return 0;
    }

    /** Full 5-card hand for a player (private + all community cards). */
    function fullHandEval(key) {
        const n = [...hands[key].num,  ...community.num];
        const s = [...hands[key].suit, ...community.suit];
        return evaluateHand(n, s);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  AI BETTING
    // ════════════════════════════════════════════════════════════════════════

    /**
     * AI decides its action for a betting sub-round.
     * Returns { action: 'check'|'bet'|'call'|'raise'|'fold', amount: number }
     */
    function aiDecide(key) {
        const cfg       = DIFFICULTY[difficulty];
        const handRank  = fullHandEval(key).rank;
        const toCall    = Math.max(0, currentBet - (contributions[key] || 0));
        const bluffing  = Math.random() < cfg.bluff;
        const effective = bluffing ? Math.min(handRank + 3, 8) : handRank;

        if (toCall === 0) {
            // No bet to call — check or open a bet
            if (effective >= cfg.raiseRank) return { action: 'bet',   amount: cfg.unit };
            return { action: 'check' };
        }

        // There is a bet to call
        if (handRank <= cfg.foldRank && !bluffing) return { action: 'fold' };
        if (effective >= cfg.raiseRank)             return { action: 'raise', amount: toCall + cfg.unit };
        if (handRank >= cfg.callRank || bluffing)   return { action: 'call',  amount: toCall };
        return { action: 'fold' };
    }

    // ════════════════════════════════════════════════════════════════════════
    //  GAME FLOW
    // ════════════════════════════════════════════════════════════════════════

    function startGame() {
        if (playerBalance < DIFFICULTY[difficulty].ante) {
            alert('Not enough balance to play at this difficulty. Please choose a lower ante.');
            return;
        }

        gameOver          = false;
        communityRevealed = 0;
        bettingRound      = 0;
        pot               = 0;
        totalWagered      = 0;
        handStartBalance  = playerBalance;
        contributions     = { user: 0, comp1: 0, comp2: 0, comp3: 0 };
        currentBet        = 0;

        // Reset player state
        hands = {
            user:  { num: [], suit: [], folded: false },
            comp1: { num: [], suit: [], folded: false },
            comp2: { num: [], suit: [], folded: false },
            comp3: { num: [], suit: [], folded: false }
        };
        community = { num: [], suit: [] };

        // Build and shuffle a single deck
        buildShuffledDeck();

        // Deal 2 private cards to each player
        PLAYERS.forEach(key => {
            for (let i = 0; i < 2; i++) {
                const c = deal();
                hands[key].num.push(c.val);
                hands[key].suit.push(c.suit);
            }
        });

        // Deal 3 community cards (held face-down until revealed)
        for (let i = 0; i < 3; i++) {
            const c = deal();
            community.num.push(c.val);
            community.suit.push(c.suit);
        }

        // Post antes
        const ante = DIFFICULTY[difficulty].ante;
        PLAYERS.forEach(key => {
            contributions[key] = ante;
            pot += ante;
            if (key === 'user') {
                playerBalance -= ante;
                totalWagered  += ante;
            }
        });
        currentBet = ante;

        // Show game area
        $('#difficultyScreen').hide();
        $('#fullGame').show();
        $('#winnerPanel').hide();
        $('#btnReplay').hide();
        $('#btnShowdown').hide();
        resetCompUI();
        renderUserCards();
        updateHUD();
        logAIAction(`Antes posted — Pot: $${pot}`);

        // Start card-backs slide-in, then begin betting
        dealCardBacks(function () {
            beginBettingRound();
        });
    }

    /** Animate card backs sliding in, call cb when done. */
    function dealCardBacks(cb) {
        $('#cDown1,#cDown2,#cDown3,#cDown4,#cDown5,#cDown6').hide();
        const ids = ['#cDown1','#cDown2','#cDown3','#cDown4','#cDown5','#cDown6'];
        let idx = 0;
        function next() {
            if (idx >= ids.length) { setTimeout(cb, 300); return; }
            $(ids[idx]).slideDown('fast', function () { idx++; next(); });
        }
        next();
    }

    function resetCompUI() {
        ['comp1','comp2','comp3'].forEach(key => {
            $(`#${key}Status`).text('').removeClass('statusFolded statusActive');
            $(`#${key}Hand`).text('');
        });
        // Restore card backs
        $('#cDown1').attr('src','../Cards/blue_back.jpg');
        $('#cDown2').attr('src','../Cards/blue_back.jpg');
        $('#cDown3').attr('src','../Cards/Green_back.jpg');
        $('#cDown4').attr('src','../Cards/Green_back.jpg');
        $('#cDown5').attr('src','../Cards/Red_back.jpg');
        $('#cDown6').attr('src','../Cards/Red_back.jpg');
        // Clear community slots
        $('#commSlot1,#commSlot2,#commSlot3').empty();
        $('#aiActionLog').empty();
        $('#yourHandName').text('');
    }

    function renderUserCards() {
        for (let i = 0; i < 2; i++) {
            $(`#userCard${i}`).html(cardImg(hands.user.num[i], hands.user.suit[i]));
        }
    }

    // ── Betting round ───────────────────────────────────────────────────────

    function beginBettingRound() {
        if (gameOver) return;

        // Reset per-round bet tracking (pot carries over)
        currentBet    = 0;
        contributions = { user: 0, comp1: 0, comp2: 0, comp3: 0 };

        const labels = ['Before First Card', 'After First Card', 'After Second Card'];
        $('#betRoundLabel').text('Bet Round ' + (bettingRound + 1) + ': ' + labels[bettingRound]);

        updateBettingUI();
        $('#bettingPanel').show();
        $('#btnRevealCard').hide();
        $('#btnShowdown').hide();
    }

    /** Re-render the action buttons based on current state. */
    function updateBettingUI() {
        const cfg    = DIFFICULTY[difficulty];
        const toCall = Math.max(0, currentBet - (contributions.user || 0));

        $('#currentBetDisplay').text('$' + currentBet);
        $('#yourContribDisplay').text('$' + (contributions.user || 0));
        $('#hudPot').text('$' + pot);

        if (toCall === 0) {
            // Player can check or open a bet
            $('#btnCheck').show();
            $('#btnCall').hide();
            $('#btnBet').show().find('span').text('$' + cfg.unit);
            $('#btnRaise').hide();
            $('#btnFold').show();
        } else {
            // There is a bet to face
            $('#btnCheck').hide();
            $('#btnCall').show().find('span').text('$' + toCall);
            $('#btnBet').hide();
            $('#btnRaise').show().find('span').text('+$' + cfg.unit);
            $('#btnFold').show();
        }

        // Disable actions the player can't afford
        const balance = playerBalance;
        if (toCall > balance) { $('#btnCall').prop('disabled', true); }
        else                  { $('#btnCall').prop('disabled', false); }
        if (toCall + cfg.unit > balance) { $('#btnRaise').prop('disabled', true); }
        else                             { $('#btnRaise').prop('disabled', false); }
        if (cfg.unit > balance) { $('#btnBet').prop('disabled', true); }
        else                    { $('#btnBet').prop('disabled', false); }
    }

    // ── Player actions ──────────────────────────────────────────────────────

    $('#btnCheck').on('click', function () { playerAct('check'); });
    $('#btnFold').on('click',  function () { playerAct('fold'); });
    $('#btnCall').on('click',  function () {
        const toCall = Math.max(0, currentBet - (contributions.user || 0));
        playerAct('call', toCall);
    });
    $('#btnBet').on('click', function () {
        playerAct('bet', DIFFICULTY[difficulty].unit);
    });
    $('#btnRaise').on('click', function () {
        playerAct('raise', DIFFICULTY[difficulty].unit);
    });

    function playerAct(action, amount) {
        $('#bettingPanel').hide();
        logAIAction(`You: ${actionLabel(action, amount)}`);

        applyAction('user', action, amount);

        if (action === 'fold') {
            hands.user.folded = true;
            endHand('fold');
            return;
        }

        // AI players act in sequence after the user
        runAIBetting(['comp1', 'comp2', 'comp3'], 0, function () {
            finishBettingRound();
        });
    }

    /** Sequentially run AI betting with small delays for readability. */
    function runAIBetting(keys, idx, cb) {
        if (idx >= keys.length) { cb(); return; }
        const key = keys[idx];
        if (hands[key].folded) { runAIBetting(keys, idx + 1, cb); return; }

        setTimeout(function () {
            const decision = aiDecide(key);
            logAIAction(`${labelFor(key)}: ${actionLabel(decision.action, decision.amount)}`);

            applyAction(key, decision.action, decision.amount);

            if (decision.action === 'fold') hands[key].folded = true;

            runAIBetting(keys, idx + 1, cb);
        }, 500);
    }

    /** Apply a bet action to the pot / tracking variables. */
    function applyAction(key, action, amount) {
        switch (action) {
            case 'check': break;
            case 'fold':  break;
            case 'call': {
                const actual = Math.min(amount, key === 'user' ? playerBalance : Infinity);
                pot += actual;
                contributions[key] = (contributions[key] || 0) + actual;
                if (key === 'user') { playerBalance -= actual; totalWagered += actual; }
                break;
            }
            case 'bet':
            case 'raise': {
                const toCall  = Math.max(0, currentBet - (contributions[key] || 0));
                const total   = toCall + (amount || DIFFICULTY[difficulty].unit);
                const actual  = Math.min(total, key === 'user' ? playerBalance : Infinity);
                pot += actual;
                contributions[key] = (contributions[key] || 0) + actual;
                currentBet = contributions[key];
                if (key === 'user') { playerBalance -= actual; totalWagered += actual; }
                break;
            }
        }
        updateHUD();
    }

    function finishBettingRound() {
        // Check if everyone but one folded
        const active = PLAYERS.filter(k => !hands[k].folded);
        if (active.length === 1) {
            if (active[0] === 'user') endHand('win');
            else endHand('lose');
            return;
        }

        if (bettingRound < 3) {
            // Reveal a community card next
            $('#btnRevealCard').show().text(
                bettingRound === 2 ? 'Deal Final Card' : 'Deal Next Card'
            );
        } else {
            $('#btnShowdown').show();
        }
    }

    // ── Community card reveal ───────────────────────────────────────────────

    $('#btnRevealCard').on('click', function () {
        $(this).hide();

        const slotId = `#commSlot${communityRevealed + 1}`;
        const v = community.num[communityRevealed];
        const s = community.suit[communityRevealed];
        $(slotId).html(cardImg(v, s));
        communityRevealed++;

        // Show user's evolving hand name
        if (communityRevealed > 0) {
            const partialN = [...hands.user.num,  ...community.num.slice(0, communityRevealed)];
            const partialS = [...hands.user.suit, ...community.suit.slice(0, communityRevealed)];
            if (partialN.length === 5) {
                const ev = evaluateHand(partialN, partialS);
                $('#yourHandName').text('– ' + ev.name);
            }
        }

        logAIAction(`--- Community card ${communityRevealed} revealed ---`);

        if (communityRevealed === 3) {
            // All community cards shown — go straight to showdown
            $('#btnShowdown').show();
        } else {
            // Another betting round
            bettingRound++;
            beginBettingRound();
        }
    });

    // ── Showdown ────────────────────────────────────────────────────────────

    $('#btnShowdown').on('click', function () {
        $(this).hide();
        bettingRound++;    // mark betting done
        runShowdown();
    });

    function runShowdown() {
        // Reveal all computer cards
        const compMap = [
            { key: 'comp1', d1: '#cDown1', d2: '#cDown2' },
            { key: 'comp2', d1: '#cDown3', d2: '#cDown4' },
            { key: 'comp3', d1: '#cDown5', d2: '#cDown6' }
        ];
        compMap.forEach(({ key, d1, d2 }) => {
            if (hands[key].folded) return;
            $(d1).replaceWith(cardImg(hands[key].num[0], hands[key].suit[0]));
            $(d2).replaceWith(cardImg(hands[key].num[1], hands[key].suit[1]));
            const ev = fullHandEval(key);
            $(`#${key}Hand`).text(ev.name);
        });

        // Evaluate all active hands
        const active = PLAYERS.filter(k => !hands[k].folded);
        let bestKey   = active[0];
        let bestEval  = fullHandEval(active[0]);
        let tiedKeys  = [active[0]];

        for (let i = 1; i < active.length; i++) {
            const k  = active[i];
            const ev = fullHandEval(k);
            const cmp = compareHands(ev, bestEval);
            if (cmp > 0) {
                bestKey  = k;
                bestEval = ev;
                tiedKeys = [k];
            } else if (cmp === 0) {
                tiedKeys.push(k);
            }
        }

        // Display computer hand names
        compMap.forEach(({ key }) => {
            if (!hands[key].folded) {
                const ev = fullHandEval(key);
                $(`#${key}Hand`).text(ev.name);
            }
        });

        // Show winner
        const userWon  = tiedKeys.includes('user');
        const winLabel = tiedKeys.length > 1
            ? tiedKeys.map(labelFor).join(' & ') + ' Tie!'
            : labelFor(tiedKeys[0]) + ' Wins!';

        let netChange = 0;
        if (userWon) {
            const share   = Math.floor(pot / tiedKeys.length);
            netChange     = share - 0;   // player already paid; we just receive pot share
            playerBalance += share;
            endHand('win', winLabel, bestEval.name, netChange);
        } else {
            endHand('lose', winLabel, bestEval.name, netChange);
        }
    }

    // ── End hand ────────────────────────────────────────────────────────────

    function endHand(result, winLabel, handName, netChange) {
        gameOver = true;
        $('#bettingPanel').hide();
        $('#btnRevealCard').hide();
        $('#btnShowdown').hide();

        let msgText, detailText, msgClass;

        if (result === 'fold') {
            msgText    = 'You folded.';
            detailText = `You lost $${totalWagered} this hand.`;
            msgClass   = 'winnerLose';
            netChange  = -totalWagered;
        } else if (result === 'win') {
            msgText    = winLabel || 'You Win!';
            detailText = `Winning hand: ${handName} — You gained $${netChange - totalWagered + totalWagered}`;
            // net = pot share received; player already subtracted bets from balance
            const gain = netChange;
            detailText = `Winning hand: ${handName} — Pot: $${pot}`;
            msgClass   = 'winnerWin';
        } else {
            msgText    = winLabel || 'You Lose!';
            detailText = `Winning hand: ${handName} — You lost $${totalWagered} this hand.`;
            msgClass   = 'winnerLose';
            netChange  = -totalWagered;
        }

        updateHUD();
        $('#winnerMsg').text(msgText).attr('class', msgClass);
        $('#winnerDetail').text(detailText);
        $('#winnerPanel').show();
        $('#btnReplay').show();

        // Save result if logged in
        if (loggedIn) {
            const won = result === 'win';
            $.ajax({
                url: '/api/game/result',
                method: 'POST',
                contentType: 'application/json',
                data: JSON.stringify({
                    won:        won,
                    betAmount:  totalWagered,
                    netChange:  won ? netChange : -totalWagered,
                    difficulty: difficulty
                }),
                success: function (d) {
                    playerBalance = d.newBalance;
                    updateHUD();
                }
            });
        }
    }

    // ── Replay ──────────────────────────────────────────────────────────────

    $('#btnReplay').on('click', function () {
        $(this).hide();
        $('#winnerPanel').hide();
        $('#fullGame').hide();
        $('#difficultyScreen').show();
        communityRevealed = 0;
        bettingRound = 0;
    });

    // ════════════════════════════════════════════════════════════════════════
    //  UI HELPERS
    // ════════════════════════════════════════════════════════════════════════

    function updateHUD() {
        $('#hudBalance').text('$' + playerBalance.toLocaleString());
        $('#hudPot').text('$' + pot);
    }

    function logAIAction(msg) {
        const log = $('#aiActionLog');
        log.append('<div class="aiLogLine">' + $('<span>').text(msg).html() + '</div>');
        log.scrollTop(log[0].scrollHeight);
    }

    function labelFor(key) {
        return key === 'user' ? 'You' : key.replace('comp', 'Computer ');
    }

    function actionLabel(action, amount) {
        switch (action) {
            case 'check': return 'Check';
            case 'fold':  return 'Fold';
            case 'call':  return `Call $${amount}`;
            case 'bet':   return `Bet $${amount}`;
            case 'raise': return `Raise +$${amount}`;
            default:      return action;
        }
    }
});
