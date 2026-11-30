# 21강 검산: 부분분수 (sympy apart + 근 대입/미분법/극한법 직접 계산)
from sympy import symbols, apart, inverse_laplace_transform, simplify, diff, limit, oo, I, Heaviside, re, im, expand, Rational

t = symbols('t', positive=True)
s = symbols('s')


def Linv(F):
    return simplify(inverse_laplace_transform(F, s, t).subs(Heaviside(t), 1))


for F in [1 / (s * (s + 1)), 1 / ((s - 1) * (s - 2)), (s + 3) / ((s + 1) * (s + 2)), 1 / ((s + 1) * (s + 3)),
          1 / ((s - 1)**2 * (s + 1)), 2 / ((s + 1) * (s**2 + 1)), 1 / (s**2 + 4), (s + 1) / (s**2 + 2 * s + 5)]:
    print(F, "| apart:", apart(F, s), "| inverse:", Linv(F))

# 반복 인수: 1/((s-1)^2 (s+1)) = A/(s+1) + B/(s-1) + C/(s-1)^2
F = 1 / ((s - 1)**2 * (s + 1))
A = simplify((F * (s + 1)).subs(s, -1))
C = simplify((F * (s - 1)**2).subs(s, 1))
B_diff = simplify(diff(F * (s - 1)**2, s).subs(s, 1))
B_lim = -A  # s*F -> 0 as s->inf  =>  A + B = 0
print("cover-up A, C:", A, C, "| B by 미분법:", B_diff, "| B by 극한법:", B_lim, "| lim sF:", limit(s * F, s, oo))
B_nonroot = simplify(F.subs(s, 0) - (A / 1 + C / 1)) / (-1)  # s=0: F(0) = A/(1) + B/(-1) + C/(1)
print("B by 근 아닌 값 s=0:", B_nonroot)

# 복소근 대입: 2/((s+1)(s^2+1)) = A/(s+1) + (Bs + C)/(s^2+1); s = i 대입 -> 실수부/허수부
G = 2 / ((s + 1) * (s**2 + 1))
val = expand(simplify((G * (s**2 + 1)).subs(s, I)))
print("s=i 에서 Bi + C =", val, "-> B =", im(val), ", C =", re(val))
# 오답: ±전략에서 1/2 빠뜨림
print("1/(s+1) - 1/(s+3) =", simplify(1 / (s + 1) - 1 / (s + 3)))
