$(document).ready(function () {

    // ── Auth nav link ───────────────────────────────────────────────────────
    $.get('/api/auth/status', function (data) {
        if (data.loggedIn) {
            $('#navAuthLink').text('Logout (' + data.username + ')');
            $('#navAuthLink').attr('href', '#').on('click', function (e) {
                e.preventDefault();
                $.post('/api/auth/logout', function () { location.reload(); });
            });
        }
    });

    // ── Tab switching ───────────────────────────────────────────────────────
    $('#tabWins').on('click', function () {
        $(this).addClass('active');
        $('#tabMoney').removeClass('active');
        $('#tableWins').show();
        $('#tableMoney').hide();
    });

    $('#tabMoney').on('click', function () {
        $(this).addClass('active');
        $('#tabWins').removeClass('active');
        $('#tableMoney').show();
        $('#tableWins').hide();
    });

    // ── Load data ───────────────────────────────────────────────────────────
    $.ajax({
        url: '/api/leaderboard',
        method: 'GET',
        success: function (data) {
            $('#lbLoading').hide();

            if (data.byWins.length === 0 && data.byMoney.length === 0) {
                $('#emptyMsg').show();
                return;
            }

            populateTable('#bodyWins', data.byWins, 'wins');
            populateTable('#bodyMoney', data.byMoney, 'money');
        },
        error: function () {
            $('#lbLoading').hide();
            $('#lbError').text('Could not load leaderboard. Make sure the server is running.').show();
        }
    });

    // ── Helpers ─────────────────────────────────────────────────────────────
    function populateTable(selector, rows, mode) {
        const tbody = $(selector);
        tbody.empty();

        rows.forEach(function (row, idx) {
            const rank = idx + 1;
            const rankClass = rank <= 3 ? 'rank' + rank : '';
            const earnClass = row.total_earnings >= 0 ? 'positive' : 'negative';
            const earnSign  = row.total_earnings >= 0 ? '+' : '';
            const balClass  = row.balance >= 1000 ? 'positive' : 'negative';

            let cells;
            if (mode === 'wins') {
                cells = `
                    <td>${rank}</td>
                    <td>${escHtml(row.username)}</td>
                    <td>${row.win_percentage}%</td>
                    <td>${row.wins}</td>
                    <td>${row.total_games}</td>
                    <td class="${balClass}">$${row.balance}</td>
                `;
            } else {
                cells = `
                    <td>${rank}</td>
                    <td>${escHtml(row.username)}</td>
                    <td class="${earnClass}">${earnSign}$${row.total_earnings}</td>
                    <td>${row.win_percentage}%</td>
                    <td>${row.total_games}</td>
                    <td class="${balClass}">$${row.balance}</td>
                `;
            }

            tbody.append(`<tr class="${rankClass}">${cells}</tr>`);
        });
    }

    function escHtml(str) {
        return $('<div>').text(str).html();
    }
});
