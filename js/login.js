$(document).ready(function () {

    // ── Tab switching ───────────────────────────────────────────────────────
    $('#showRegister').on('click', function (e) {
        e.preventDefault();
        $('#loginForm').hide();
        $('#registerForm').show();
        $('#formTitle').text('Create Account');
        $('#errorMsg').hide();
    });

    $('#showLogin').on('click', function (e) {
        e.preventDefault();
        $('#registerForm').hide();
        $('#loginForm').show();
        $('#formTitle').text('Login');
        $('#errorMsg').hide();
    });

    // ── Login ───────────────────────────────────────────────────────────────
    $('#loginBtn').on('click', function () {
        const username = $('#loginUser').val().trim();
        const password = $('#loginPass').val();
        if (!username || !password) {
            showError('Please enter your username and password.');
            return;
        }
        $.ajax({
            url: '/api/auth/login',
            method: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({ username, password }),
            success: function (data) {
                showSuccess(`Welcome back, ${data.username}! Your balance: $${data.balance}`);
            },
            error: function (xhr) {
                showError(xhr.responseJSON ? xhr.responseJSON.error : 'Login failed.');
            }
        });
    });

    // Allow Enter key to submit login
    $('#loginUser, #loginPass').on('keypress', function (e) {
        if (e.which === 13) $('#loginBtn').click();
    });

    // ── Register ────────────────────────────────────────────────────────────
    $('#registerBtn').on('click', function () {
        const username = $('#regUser').val().trim();
        const password = $('#regPass').val();
        const password2 = $('#regPass2').val();

        if (!username || !password || !password2) {
            showError('Please fill in all fields.');
            return;
        }
        if (password !== password2) {
            showError('Passwords do not match.');
            return;
        }

        $.ajax({
            url: '/api/auth/register',
            method: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({ username, password }),
            success: function (data) {
                showSuccess(`Account created! Welcome, ${data.username}! Starting balance: $${data.balance}`);
            },
            error: function (xhr) {
                showError(xhr.responseJSON ? xhr.responseJSON.error : 'Registration failed.');
            }
        });
    });

    $('#regUser, #regPass, #regPass2').on('keypress', function (e) {
        if (e.which === 13) $('#registerBtn').click();
    });

    // ── Helpers ─────────────────────────────────────────────────────────────
    function showError(msg) {
        $('#errorMsg').text(msg).show();
    }

    function showSuccess(msg) {
        $('#errorMsg').hide();
        $('#loginForm').hide();
        $('#registerForm').hide();
        $('#successMsg').text(msg);
        $('#successPanel').show();
    }
});
